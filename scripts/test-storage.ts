// Loads the configuration the way a hosted site with Vercel Blob does, and checks that every
// upload collection can be read: the storage plugin's fields must exist in the migrations too.
// Then runs uploads end to end against a stand-in for the Blob service: every file goes into its
// own random folder, files are served and deleted from the right place, and a file only a release
// still shows stays servable. (Disposable local database only.)
import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, describe, test } from 'node:test'
import type { Media, SiteRelease } from '../src/payload-types'

nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const store = 'teststore'
const publicHost = `${store}.public.blob.vercel-storage.com`
process.env.BLOB_READ_WRITE_TOKEN = `vercel_blob_rw_${store}_not-a-real-token`
delete process.env.BLOB_STORE_ID

// The Blob service: PUT /?pathname= stores, GET /?url= describes, POST /delete removes, and the
// store's public address (redirected here) serves the bytes.
const files = new Map<string, { data: Buffer; type: string; at: Date }>()
const keyOf = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1))
const server = http.createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const body = Buffer.concat(chunks)
  const url = new URL(req.url || '/', 'http://blob.test')
  const json = (status: number, value: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(value))
  }
  const describe = (pathname: string) => {
    const file = files.get(pathname)!
    const address = `https://${publicHost}/${pathname.split('/').map(encodeURIComponent).join('/')}`
    return {
      url: address,
      downloadUrl: `${address}?download=1`,
      pathname,
      size: file.data.length,
      uploadedAt: file.at.toISOString(),
      contentType: file.type,
      contentDisposition: 'inline',
      cacheControl: 'public, max-age=31536000',
      etag: '"test"',
    }
  }
  if (url.pathname.startsWith('/public/')) {
    const file = files.get(decodeURIComponent(url.pathname.slice('/public/'.length)))
    if (!file) return void res.writeHead(404).end()
    res.writeHead(200, { 'content-type': file.type })
    return void res.end(file.data)
  }
  if (req.method === 'PUT') {
    const pathname = url.searchParams.get('pathname')!
    const type = String(req.headers['x-content-type'] || 'application/octet-stream')
    files.set(pathname, { data: body, type, at: new Date() })
    return json(200, describe(pathname))
  }
  if (req.method === 'GET' && url.searchParams.has('url')) {
    const pathname = keyOf(url.searchParams.get('url')!)
    return files.has(pathname)
      ? json(200, describe(pathname))
      : json(404, { error: { code: 'not_found', message: 'The requested blob does not exist' } })
  }
  if (req.method === 'POST' && url.pathname === '/delete') {
    for (const address of JSON.parse(body.toString()).urls as string[]) files.delete(keyOf(address))
    return json(200, {})
  }
  json(400, { error: { code: 'bad_request', message: 'Unexpected request' } })
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const service = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
process.env.VERCEL_BLOB_API_URL = service
const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => {
  const address = new URL(input instanceof Request ? input.url : String(input))
  return address.hostname === publicHost
    ? realFetch(`${service}/public${address.pathname}`, init)
    : realFetch(input, init)
}

const { getPayload, createLocalReq } = await import('payload')
const { default: config } = await import('../payload.config')
const { changePublication, releaseID } = await import('../src/lib/releases')
const { readStoredFile, storedFileExists } = await import('../src/cms/storage/exists')
const { exportContent } = await import('../src/lib/content-transfer/export')
const { fileKey } = await import('../src/lib/content-transfer/bundle')
const { preparedRelease, liveFiles } = await import('../src/lib/release-cache')
const { releaseFileResponse } = await import('../src/lib/release-assets')
const payload = await getPayload({ config })
const uploads = payload.config.collections.filter((c) => c.upload).map((c) => c.slug)

const admin = {
  ...(await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 }))
    .docs[0],
  collection: 'users' as const,
}
const stamp = Date.now()
const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
// A different 1×1 picture, for a file the workspace stores later under the same name.
const otherPixel = await (
  await import('sharp')
)
  .default({ create: { width: 1, height: 1, channels: 3, background: '#ff0000' } })
  .png()
  .toBuffer()
const png = (name: string, data = pixel) => ({
  data,
  name,
  size: data.length,
  mimetype: 'image/png',
})
const media = payload.collections.media.config
// A file as staff or a visitor gets it: through Payload's file route, or pinned to a release
// (/api/release-files/<release>/…), as the site's pages address released files.
const serve = async (filename: string, { release = 0, visitor = false } = {}) => {
  if (release)
    return releaseFileResponse(payload, visitor ? {} : { user: admin }, release, 'media', filename)
  const req = await createLocalReq({ user: admin }, payload)
  for (const handler of media.upload.handlers || []) {
    const response = await handler(req, {
      doc: undefined,
      headers: new Headers(),
      params: { collection: 'media', filename },
    } as never)
    if (response instanceof Response) return response
  }
  throw new Error('No storage handler answered')
}
// What Payload's file route decides for an anonymous visitor: allowed outright, or allowed when a
// record matching the returned query holds the file.
const visitorMayLoad = async (filename: string) => {
  const access = await media.access.read!({
    req: await createLocalReq({}, payload),
    data: { filename },
    isReadingStaticFile: true,
  } as never)
  if (typeof access !== 'object') return access === true
  const holder = {
    or: [
      { filename: { equals: filename } },
      ...(media.upload.imageSizes || []).map((s) => ({
        [`sizes.${s.name}.filename`]: { equals: filename },
      })),
    ],
  }
  const { totalDocs } = await payload.count({
    collection: 'media',
    where: { and: [holder, access] },
    overrideAccess: true,
  })
  return totalDocs > 0
}
const created: (number | string)[] = []
let page: { id: number | string } | null = null
after(async () => {
  if (page) await payload.delete({ collection: 'pages', id: page.id, overrideAccess: true })
  for (const id of created)
    await payload.delete({ collection: 'media', id, overrideAccess: true }).catch(() => {})
  server.close()
  await payload.destroy()
})
// Cases run in order and build on each other.
let image: Media
let key: string
let release: SiteRelease
let replaced: Media
let newKey: string

test(`with Blob storage, every upload collection (${uploads.join(', ')}) can be read: the storage plugin's fields are in the migrations`, async () => {
  assert(uploads.includes('media') && uploads.includes('fonts'))
  for (const collection of uploads) {
    const fields = payload.collections[collection].config.flattenedFields.map((f) => f.name)
    assert(fields.includes('_objectKey'), `${collection} has the storage plugin's fields`)
    await payload.find({ collection, limit: 1, depth: 0 })
  }
})

test('a new upload goes into its own random, server-chosen folder, and is read, exported and served from it', async () => {
  image = await payload.create({
    collection: 'media',
    data: { alt: 'Blob folder test', _objectKey: 'chosen-by-client' } as never,
    file: png(`blob-folder-${stamp}.png`),
    user: admin,
    overrideAccess: false,
  })
  created.push(image.id)
  key = image._objectKey!
  assert.match(String(key), /^[0-9a-f]{32}$/, 'the server chooses a random folder')
  assert(files.has(`${key}/${image.filename}`), 'the file is stored in its folder')
  assert(!files.has(image.filename!), 'nothing is stored at a guessable address')
  assert(await storedFileExists(payload, 'media', image), 'content imports find the file')
  assert.deepEqual(await readStoredFile(payload, 'media', image), pixel, 'and can read it')
  // The record's address is the site's own file route (released files only), so server features
  // read files straight from storage: automatic alt text and content export.
  assert(
    !new URL(String(image.url), 'http://site.test').hostname.endsWith('.blob.vercel-storage.com'),
    'files are served by the site',
  )
  const bundle = await exportContent(payload, {
    only: (slug, doc) => slug === 'media' && doc.id === image.id,
  })
  const exported = bundle.files[fileKey('media', image.id)]
  assert(exported, 'content export includes an unreleased image')
  assert.deepEqual(Buffer.from(exported.data), pixel, 'with its file')
  assert(
    !('_objectKey' in (bundle.records.media?.[Object.keys(bundle.records.media)[0]]?.[0] || {})),
    'exports leave out the storage folder',
  )
  const fresh = await serve(image.filename!)
  assert.equal(fresh.status, 200, 'the site serves the file from its folder')
  assert.deepEqual(Buffer.from(await fresh.arrayBuffer()), pixel)
  assert.equal(fresh.headers.get('cache-control'), 'private, no-store', 'unreleased: not cached')
})

test('nobody can move a record to another folder, and visitors never see the folder', async () => {
  const edited = await payload.update({
    collection: 'media',
    id: image.id,
    data: { alt: 'Edited', _objectKey: 'other-folder' } as never,
    user: admin,
    overrideAccess: false,
  })
  assert.equal(edited._objectKey, key, 'an edit keeps the folder')
  const field = payload.collections.media.config.fields.find(
    (f) => 'name' in f && f.name === '_objectKey',
  ) as { access?: { read?: (args: object) => unknown } }
  assert.equal(
    await field.access?.read?.({ req: await createLocalReq({}, payload) }),
    false,
    'visitors cannot read the folder',
  )
})

test('a release that shows the image records where its file is', async () => {
  page = await payload.create({
    collection: 'pages',
    data: {
      title: 'Blob folder test',
      slug: `blob-folder-${stamp}`,
      summary: 'Shows an image stored in a random folder.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Hero',
            props: {
              id: 'h0',
              eyebrow: '',
              heading: 'H',
              body: '',
              media: { image: image.id, alt: '', decorative: true },
              primary: { label: '', href: '' },
              secondary: { label: '', href: '' },
              layout: 'stacked',
            },
          },
        ],
      },
      _status: 'published',
    } as never,
  })
  let state = await payload.findGlobal({ slug: 'publication', depth: 0 })
  await changePublication(payload, admin, 'preview', releaseID(state.previewRelease))
  state = await payload.findGlobal({ slug: 'publication', depth: 0 })
  release = await payload.findByID({
    collection: 'site-releases',
    id: releaseID(state.previewRelease)!,
    depth: 0,
  })
  const released = (
    release.snapshot as { collections: { media: Record<string, unknown>[] } }
  ).collections.media.find((m) => m.id === image.id)
  assert.equal(released?._objectKey, key, 'the release records where the file is')
})

// Then the image's file is replaced: the new file gets a new folder and stays private until a
// release shows it; the released file is kept and still served.
describe('while the preview is public', () => {
  before(() =>
    payload.updateGlobal({
      slug: 'publication',
      data: { previewAccess: 'public' },
      overrideAccess: true,
    }),
  )
  after(() =>
    payload.updateGlobal({
      slug: 'publication',
      data: { previewAccess: 'private' },
      overrideAccess: true,
    }),
  )

  test('visitors may load the released file, and pages address it through the release, never by its folder', async () => {
    assert(await visitorMayLoad(image.filename!), 'visitors may load the released file')
    // Pages address the released file through the release: the site's file route pinned to it,
    // or on Live straight from Blob, in the folder the release records. Never the folder itself.
    const prepared = (await preparedRelease(payload, release.id))!
    const shown = prepared.public.collections.media.find((m) => m.id === image.id)!
    assert.equal(shown.url, `/api/release-files/${release.id}/media/${image.filename}`)
    assert(!('_objectKey' in shown), 'pages never receive the folder')
    assert.equal(
      liveFiles(prepared).collections.media.find((m) => m.id === image.id)!.url,
      `https://${publicHost}/${key}/${image.filename}`,
      'Live addresses the release’s file in Blob',
    )
  })

  test('after Edit Image stores the file again, the release still serves its own file and the workspace gets the new one', async () => {
    // Edit Image (a new focal point or crop) stores the file again under the same name, in a new
    // folder. Set up here as storage holds it afterwards (re-cropping fetches the original through
    // the running site, which this test has not got).
    const recropped = 'f'.repeat(32)
    files.set(`${recropped}/${image.filename}`, {
      data: otherPixel,
      type: 'image/png',
      at: new Date(),
    })
    await payload.db.updateOne({
      collection: 'media',
      id: image.id,
      data: { _objectKey: recropped },
    })
    // The release's address still serves the release's file, to visitors too; the workspace
    // (signed in, unpinned) gets the new one.
    for (const visitor of [false, true]) {
      const old = await serve(image.filename!, { release: release.id, visitor })
      assert.equal(old.status, 200, 'the released file is still served')
      assert.deepEqual(Buffer.from(await old.arrayBuffer()), pixel, 'the release’s own file')
    }
    assert.deepEqual(
      Buffer.from(await (await serve(image.filename!)).arrayBuffer()),
      otherPixel,
      'the workspace sees its new file',
    )
    // A visitor cannot use a release they may not see.
    assert.equal(
      (await serve(image.filename!, { release: release.id + 1000, visitor: true })).status,
      404,
      'an address pinned to another release is refused',
    )
    await payload.db.updateOne({ collection: 'media', id: image.id, data: { _objectKey: key } })
    files.delete(`${recropped}/${image.filename}`)
  })

  test('a replaced file gets a new folder and stays private; the released file is kept and still served', async () => {
    replaced = await payload.update({
      collection: 'media',
      id: image.id,
      data: {},
      file: png(`blob-folder-${stamp}.png`),
      user: admin,
      overrideAccess: false,
    })
    newKey = replaced._objectKey!
    assert.notEqual(newKey, key, 'a replaced file gets a new folder')
    assert(files.has(`${newKey}/${replaced.filename}`), 'the new file is stored in it')
    assert(files.has(`${key}/${image.filename}`), 'the released file is kept')
    assert(
      !(await visitorMayLoad(replaced.filename!)),
      'a released record’s new, unreleased file is private',
    )
    const old = await serve(image.filename!, { release: release.id, visitor: true })
    assert.equal(old.status, 200, 'the released file is still served')
    assert.deepEqual(Buffer.from(await old.arrayBuffer()), pixel)
  })

  test('deleting the record removes its unreleased file and keeps the released one servable', async () => {
    await payload.delete({ collection: 'media', id: image.id, user: admin, overrideAccess: false })
    created.splice(created.indexOf(image.id), 1)
    assert(!files.has(`${newKey}/${replaced.filename}`), 'the unreleased file is deleted')
    assert(files.has(`${key}/${image.filename}`), 'the released file survives the delete')
    assert.equal((await serve(image.filename!)).status, 200, 'and is still served')
    assert(await visitorMayLoad(image.filename!))
  })
})

test('an unreleased upload’s file is deleted with its record', async () => {
  const scratch = await payload.create({
    collection: 'media',
    data: { alt: 'Blob delete test' },
    file: png(`blob-delete-${stamp}.png`),
    user: admin,
    overrideAccess: false,
  })
  assert(files.has(`${scratch._objectKey}/${scratch.filename}`))
  await payload.delete({ collection: 'media', id: scratch.id, user: admin, overrideAccess: false })
  assert(!files.has(`${scratch._objectKey}/${scratch.filename}`), 'its file is deleted')
})
