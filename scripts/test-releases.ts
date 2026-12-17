import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { changePublication, releaseID, type Snapshot } from '../src/lib/releases'
import { designosVersion, releaseFormat } from '../src/lib/release-format'
import { policyApproval } from '../src/cms/protection'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload, createLocalReq } = await import('payload')
const { default: config } = await import('../payload.config')
const { aiBridge } = await import('../src/cms/ai-bridge')
const { makeShareToken, previewPolicy, shareCookie } = await import('../src/lib/preview-access')
const payload = await getPayload({ config })
const admin = {
  ...(await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 }))
    .docs[0],
  collection: 'users' as const,
}
const original = await payload.findGlobal({ slug: 'theme', depth: 0 })
const originalSettings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
const ai = await payload.create({
  collection: 'users',
  data: {
    name: 'Test AI',
    email: `ai-${Date.now()}@example.test`,
    password: 'temporary-test-password-1234',
    role: 'ai',
  },
})
const aiUser = { ...ai, collection: 'users' as const }
const releases: number[] = []
try {
  const req = await createLocalReq({ user: admin, context: { policyApproval } }, payload)
  const asset = (await payload.find({ collection: 'media', limit: 1 })).docs[0]
  if (asset) {
    await payload.updateGlobal({ slug: 'site-settings', data: { logo: asset.id }, req })
    await payload.updateGlobal({
      slug: 'site-settings',
      data: { protection: { logo: { state: 'locked' } } },
      req,
    })
    await assert.rejects(
      payload.update({
        collection: 'media',
        id: asset.id,
        data: { alt: 'Changed linked logo' },
        user: aiUser,
        context: { aiBridge },
        overrideAccess: false,
      }),
      /locked brand field/,
    )
    await payload.updateGlobal({ slug: 'site-settings', data: { protection: {} }, req })
    await payload.updateGlobal({
      slug: 'site-settings',
      data: { logo: originalSettings.logo || null, protection: originalSettings.protection || {} },
      req,
    })
  }
  await payload.updateGlobal({
    slug: 'theme',
    data: { protection: { canvas: { state: 'locked', by: admin.email } } },
    req,
  })
  await assert.rejects(
    payload.updateGlobal({
      slug: 'theme',
      data: { canvas: '#112233' },
      user: aiUser,
      context: { aiBridge },
      overrideAccess: false,
    }),
    /locked/,
  )
  await assert.rejects(
    payload.updateGlobal({
      slug: 'theme',
      data: { protection: {} },
      user: aiUser,
      context: { aiBridge },
      overrideAccess: false,
    }),
    /approval controls/,
  )
  // A restore that would change a locked value is refused; one that only touches unlocked
  // fields succeeds and keeps the current locks (old approval records never come back).
  const lockedCanvas = (await payload.findGlobal({ slug: 'theme', depth: 0 })).canvas
  const otherCanvas = (
    await payload.findGlobalVersions({
      slug: 'theme',
      where: { 'version.canvas': { not_equals: lockedCanvas } },
      sort: '-updatedAt',
      limit: 1,
    })
  ).docs[0]
  if (otherCanvas)
    await assert.rejects(
      payload.restoreGlobalVersion({
        slug: 'theme',
        id: otherCanvas.id,
        user: aiUser,
        context: { aiBridge },
        overrideAccess: false,
      }),
      /locked/,
    )
  const sameCanvas = (
    await payload.findGlobalVersions({
      slug: 'theme',
      where: { 'version.canvas': { equals: lockedCanvas } },
      sort: '-updatedAt',
      limit: 1,
    })
  ).docs[0]
  await payload.restoreGlobalVersion({
    slug: 'theme',
    id: sameCanvas.id,
    user: aiUser,
    context: { aiBridge },
    overrideAccess: false,
  })
  assert.equal(
    (
      (await payload.findGlobal({ slug: 'theme', depth: 0 })).protection as Record<
        string,
        { state: string }
      >
    ).canvas.state,
    'locked',
  )
  await payload.updateGlobal({
    slug: 'theme',
    data: { accent: '#123456' },
    user: aiUser,
    context: { aiBridge },
    overrideAccess: false,
  })
  await assert.rejects(
    changePublication(payload, aiUser, 'preview', releaseID(state.previewRelease)),
    /Only a person/,
  )
  await changePublication(payload, admin, 'preview', releaseID(state.previewRelease))
  let current = await payload.findGlobal({ slug: 'publication', depth: 0 })
  const preview = releaseID(current.previewRelease)!
  releases.push(preview)
  await changePublication(payload, admin, 'publish', preview)
  await payload.updateGlobal({
    slug: 'theme',
    data: { accent: '#654321' },
    user: aiUser,
    context: { aiBridge },
    overrideAccess: false,
  })
  const frozen = await payload.findByID({ collection: 'site-releases', id: preview })
  assert.equal(
    (frozen.snapshot as Snapshot).globals.theme.accent,
    '#123456',
    'Live snapshot must not change after edits',
  )
  assert.equal(frozen.formatVersion, releaseFormat, 'releases record their format')
  assert.equal(frozen.designosVersion, designosVersion, 'releases record the Design OS version')
  await changePublication(payload, admin, 'preview', preview)
  current = await payload.findGlobal({ slug: 'publication', depth: 0 })
  releases.push(releaseID(current.previewRelease)!)
  assert.equal(releaseID(current.liveRelease), preview, 'Saving Preview must not change Live')
  await assert.rejects(changePublication(payload, admin, 'publish', preview), /Preview changed/)
  const media = (frozen.snapshot as Snapshot).collections.media[0]
  if (media) {
    // Replacing a released image is allowed: the record gets a new file under a new name and the
    // releases keep showing (and serving) the old one.
    const before = await payload.findByID({ collection: 'media', id: Number(media.id), depth: 0 })
    const oldFiles = [before.filename, ...Object.values(before.sizes || {}).map((s) => s?.filename)]
      .filter((n): n is string => Boolean(n))
      .filter((n) => existsSync(path.join('media', n)))
    const bytes = await readFile(path.join('media', before.filename!))
    const replaced = await payload.update({
      collection: 'media',
      id: before.id,
      data: {},
      file: { data: bytes, name: before.filename!, size: bytes.length, mimetype: before.mimeType! },
      user: admin,
      overrideAccess: false,
    })
    assert.notEqual(replaced.filename, before.filename, 'a same-named replacement gets a new name')
    assert(existsSync(path.join('media', replaced.filename!)), 'the new file is stored')
    for (const name of oldFiles)
      assert(existsSync(path.join('media', name)), `released file ${name} is kept`)
    const anonymous = await createLocalReq({}, payload)
    const read = payload.collections.media.config.access.read
    assert.equal(
      await read({
        req: anonymous,
        data: { filename: before.filename },
        isReadingStaticFile: true,
      }),
      true,
      'visitors can still load the file a current release shows',
    )
    assert.notEqual(
      await read({
        req: anonymous,
        data: { filename: 'never-released.png' },
        isReadingStaticFile: true,
      }),
      true,
      'unreleased filenames stay private',
    )
  }
  // Media folders: AI contributors may organise but never delete folders.
  {
    const folder = await payload.create({
      collection: 'payload-folders',
      data: { name: `AI folder ${Date.now()}`, folderType: ['media'] },
      user: aiUser,
      context: { aiBridge },
      overrideAccess: false,
    })
    if (media)
      await payload.update({
        collection: 'media',
        id: Number(media.id),
        data: { folder: folder.id },
        user: aiUser,
        context: { aiBridge },
        overrideAccess: false,
      })
    await assert.rejects(
      payload.delete({
        collection: 'payload-folders',
        id: folder.id,
        user: aiUser,
        context: { aiBridge },
        overrideAccess: false,
      }),
    )
    await payload.delete({
      collection: 'payload-folders',
      id: folder.id,
      user: admin,
      overrideAccess: false,
    })
    if (media)
      assert.equal(
        (await payload.findByID({ collection: 'media', id: Number(media.id), depth: 0 })).folder ??
          null,
        null,
        'deleting a folder leaves its images in the library',
      )
  }
  await assert.rejects(
    payload.update({
      collection: 'site-releases',
      id: preview,
      data: { label: 'mutated' },
      user: aiUser,
      context: { aiBridge },
      overrideAccess: false,
    }),
  )
  await changePublication(payload, admin, 'unpublish', preview)
  assert.equal(
    releaseID((await payload.findGlobal({ slug: 'publication', depth: 0 })).liveRelease),
    null,
  )
  await payload.updateGlobal({
    slug: 'theme',
    data: { protection: { canvas: { state: 'approved' } } },
    req,
  })
  await payload.updateGlobal({
    slug: 'theme',
    data: { canvas: '#112233' },
    user: admin,
    overrideAccess: false,
  })
  // Releases leave out page templates and form delivery settings, keep only referenced uploads,
  // and anonymous visitors can read only released files.
  const stamp = Date.now()
  const template = await payload.create({
    collection: 'pages',
    data: {
      title: 'Template test',
      slug: `template-${stamp}`,
      summary: 'A template that must never be released.',
      isTemplate: true,
      _status: 'published',
    },
  })
  const deliveryForm = await payload.create({
    collection: 'forms',
    data: {
      title: 'Release form test',
      fields: [{ label: 'Email', name: 'email', type: 'email', required: true }],
      webhookURL: 'https://hooks.example.com/x',
      notify: 'owner@example.test',
    },
    user: admin,
  })
  const unused = await payload.create({
    collection: 'media',
    data: { alt: 'Unreleased upload test' },
    file: {
      data: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
      name: `unreleased-${stamp}.png`,
      size: 68,
      mimetype: 'image/png',
    },
  })
  // Approved Facts reach a release only as their public projection, and only when cited.
  const factData = {
    category: 'other' as const,
    verification: 'verified' as const,
    sourceNote: `PRIVATE-SOURCE-NOTE ${stamp}`,
    notes: `PRIVATE-NOTES ${stamp}`,
    publicSource: { title: `Public report ${stamp}`, url: 'https://example.com/report' },
  }
  const citableFact = await payload.create({
    collection: 'approved-facts',
    data: { ...factData, statement: `Citable fact ${stamp}`, citable: true },
  })
  const privateFact = await payload.create({
    collection: 'approved-facts',
    data: { ...factData, statement: `Private fact ${stamp}`, citable: false },
  })
  try {
    current = await payload.findGlobal({ slug: 'publication', depth: 0 })
    await changePublication(payload, admin, 'preview', releaseID(current.previewRelease))
    current = await payload.findGlobal({ slug: 'publication', depth: 0 })
    releases.push(releaseID(current.previewRelease)!)
    const snapshot = (
      await payload.findByID({
        collection: 'site-releases',
        id: releaseID(current.previewRelease)!,
      })
    ).snapshot as Snapshot
    assert(
      !snapshot.collections.pages.some((p) => p.id === template.id),
      'templates are not released',
    )
    assert.deepEqual(
      snapshot.facts?.find((f) => f.id === citableFact.id),
      {
        id: citableFact.id,
        statement: `Citable fact ${stamp}`,
        source: {
          title: `Public report ${stamp}`,
          publisher: null,
          url: 'https://example.com/report',
          date: null,
        },
      },
      'a citable fact is released with its public source only',
    )
    assert(
      !snapshot.facts?.some((f) => f.id === privateFact.id),
      'a fact that cannot be cited is not released',
    )
    assert(
      !JSON.stringify(snapshot).includes('PRIVATE-'),
      'source notes and internal notes are never released',
    )
    const releasedForm = snapshot.collections.forms.find((f) => f.id === deliveryForm.id)
    assert(releasedForm, 'forms are released')
    for (const key of ['webhookURL', 'webhookSecret', 'notify'])
      assert(!(key in releasedForm), `${key} must not be released`)
    assert(
      !snapshot.collections.media.some((m) => m.id === unused.id),
      'unreferenced uploads are not released',
    )
    // The release carries its search index, covering its own searchable records only.
    assert.equal(snapshot.search?.v, 1, 'releases carry a search index')
    assert(
      snapshot.search!.docs.some(
        ([c, id]) =>
          c === 'pages' &&
          id === String(snapshot.collections.pages.find((p) => p.slug === 'home')!.id),
      ),
      'the index covers released pages',
    )
    assert(
      !snapshot.search!.docs.some(([, id]) => id === String(template.id)),
      'the index leaves out what is not released',
    )
    const { searchSite } = await import('../src/lib/site-search')
    const home = snapshot.collections.pages.find((p) => p.slug === 'home')!
    const word =
      String(home.title)
        .split(/\s+/)
        .find((w) => w.length > 4) ?? String(home.title)
    assert(
      searchSite(snapshot.search!, snapshot, word).some((hit) => hit.path === '/'),
      `searching the release finds the home page by "${word}"`,
    )
    // A visitor with a Preview share link (Live is unpublished here, and Preview is private).
    const sharedVisitor = await createLocalReq({}, payload)
    sharedVisitor.headers = new Headers({
      cookie: `${shareCookie}=${makeShareToken((await previewPolicy(payload)).epoch, 1).token}`,
    })
    await assert.rejects(
      payload.find({ collection: 'media', overrideAccess: false, depth: 0 }),
      /not allowed/,
      'with nothing Live and Preview private, visitors see no uploads',
    )
    const anonymous = await payload.find({
      collection: 'media',
      overrideAccess: false,
      limit: 1000,
      depth: 0,
      req: sharedVisitor,
    })
    assert(anonymous.docs.length > 0, 'a share link shows the uploads Preview uses')
    assert(!anonymous.docs.some((m) => m.id === unused.id), 'unreleased uploads are private')
    assert(
      anonymous.docs.every((m) => !('context' in m) || m.context === undefined),
      'internal media notes are staff-only',
    )

    // Private Preview: a file only the Preview release shows is served to people signed in and to
    // visitors with a valid share link, and to everyone once Preview is made public.
    const previewOnly = await payload.create({
      collection: 'media',
      data: { alt: 'Preview-only upload test' },
      file: {
        data: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
          'base64',
        ),
        name: `preview-only-${stamp}.png`,
        size: 70,
        mimetype: 'image/png',
      },
    })
    const showcase = await payload.create({
      collection: 'pages',
      data: {
        title: 'Preview-only image test',
        slug: `preview-only-${stamp}`,
        summary: 'Shows an image only Preview has.',
        _status: 'published',
        composition: {
          root: { props: {} },
          content: [
            {
              type: 'Hero',
              props: {
                id: 'hero',
                eyebrow: '',
                heading: 'Preview only',
                body: '',
                media: { image: previewOnly.id, alt: '', decorative: true },
                primary: { label: '', href: '' },
                secondary: { label: '', href: '' },
                layout: 'stacked',
              },
            },
          ],
        },
      } as never,
    })
    try {
      current = await payload.findGlobal({ slug: 'publication', depth: 0 })
      await changePublication(payload, admin, 'preview', releaseID(current.previewRelease))
      current = await payload.findGlobal({ slug: 'publication', depth: 0 })
      releases.push(releaseID(current.previewRelease)!)
      const snapshotOf = async (id: unknown) =>
        id
          ? ((await payload.findByID({ collection: 'site-releases', id: releaseID(id)! }))
              .snapshot as Snapshot)
          : null
      assert(
        (await snapshotOf(current.previewRelease))!.collections.media.some(
          (m) => m.id === previewOnly.id,
        ),
        'Preview shows the image',
      )
      assert(
        !(await snapshotOf(current.liveRelease))?.collections.media.some(
          (m) => m.id === previewOnly.id,
        ),
        'Live does not',
      )
      const read = payload.collections.media.config.access.read
      const visitor = async (cookie?: string) => {
        const req = await createLocalReq({}, payload)
        req.headers = new Headers(cookie ? { cookie } : {})
        return (
          (await read({
            req,
            data: { filename: previewOnly.filename },
            isReadingStaticFile: true,
          })) === true
        )
      }
      const policy = await previewPolicy(payload)
      assert.equal(policy.access, 'private', 'Preview is private by default')
      const link = makeShareToken(policy.epoch, 7).token
      assert.equal(
        await visitor(),
        false,
        'a visitor without a link cannot load a Preview-only file',
      )
      assert.equal(await visitor(`${shareCookie}=${link}`), true, 'a share link can')
      assert.equal(
        await visitor(`${shareCookie}=${link.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))}`),
        false,
        'a forged link cannot',
      )
      assert.equal(
        await visitor(`${shareCookie}=${makeShareToken(policy.epoch, -1).token}`),
        false,
        'an expired link cannot',
      )
      await payload.updateGlobal({
        slug: 'publication',
        data: { previewShareEpoch: policy.epoch + 1 },
        overrideAccess: true,
      })
      assert.equal(await visitor(`${shareCookie}=${link}`), false, 'a revoked link cannot')
      await payload.updateGlobal({
        slug: 'publication',
        data: { previewAccess: 'public' },
        overrideAccess: true,
      })
      assert.equal(await visitor(), true, 'anyone can once Preview is public')
    } finally {
      await payload.updateGlobal({
        slug: 'publication',
        data: { previewAccess: 'private' },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'pages', id: showcase.id, overrideAccess: true })
    }

    // People can delete images a release uses, in bulk; the release keeps showing and serving
    // the files. AI accounts can't delete.
    const pixel = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    )
    const doomed = []
    for (const n of [1, 2])
      doomed.push(
        await payload.create({
          collection: 'media',
          data: { alt: `Released delete test ${n}` },
          file: {
            data: pixel,
            name: `released-delete-${stamp}-${n}.png`,
            size: 68,
            mimetype: 'image/png',
          },
        }),
      )
    const usesThem = await payload.create({
      collection: 'pages',
      data: {
        title: 'Released delete test',
        slug: `released-delete-${stamp}`,
        summary: 'Uses two images that are deleted after release.',
        composition: {
          root: { props: {} },
          content: doomed.map((m, i) => ({
            type: 'Hero',
            props: {
              id: `h${i}`,
              eyebrow: '',
              heading: 'H',
              body: '',
              media: { image: m.id, alt: '', decorative: true },
              primary: { label: '', href: '' },
              secondary: { label: '', href: '' },
              layout: 'stacked',
            },
          })),
        },
        _status: 'published',
      } as never,
    })
    try {
      current = await payload.findGlobal({ slug: 'publication', depth: 0 })
      await changePublication(payload, admin, 'preview', releaseID(current.previewRelease))
      current = await payload.findGlobal({ slug: 'publication', depth: 0 })
      releases.push(releaseID(current.previewRelease)!)
      const withImages = (
        await payload.findByID({
          collection: 'site-releases',
          id: releaseID(current.previewRelease)!,
        })
      ).snapshot as Snapshot
      for (const m of doomed)
        assert(
          withImages.collections.media.some((r) => r.id === m.id),
          'the images are released',
        )
      await assert.rejects(
        payload.delete({
          collection: 'media',
          id: doomed[0].id,
          user: aiUser,
          context: { aiBridge },
          overrideAccess: false,
        }),
      )
      // Payload runs a bulk delete's records concurrently. Replay the interleaving that lost a
      // released file (CI, 2026-12-15): both records stash their files, the first record's file is
      // removed and its afterDelete runs before the second record's file is removed.
      {
        const media = payload.collections.media.config
        const bulk = await createLocalReq({ user: admin }, payload)
        bulk.transactionID = (await payload.db.beginTransaction()) ?? undefined
        const run = async (hooks: unknown[] | undefined, args: object) => {
          for (const hook of (hooks || []) as ((a: object) => unknown)[])
            await hook({ collection: media, context: bulk.context, req: bulk, ...args })
        }
        const files = doomed.map((m) => path.join('media', m.filename!))
        const backup = await Promise.all(files.map((f) => readFile(f)))
        try {
          for (const m of doomed) await run(media.hooks.beforeDelete, { id: m.id })
          await unlink(files[0])
          await run(media.hooks.afterDelete, { id: doomed[0].id, doc: doomed[0] })
          await unlink(files[1])
          await run(media.hooks.afterDelete, { id: doomed[1].id, doc: doomed[1] })
          const kept = files.map((f) => existsSync(f))
          // Put any lost file back so the rest of this suite runs on a consistent library.
          for (const [i, f] of files.entries()) if (!kept[i]) await writeFile(f, backup[i])
          for (const [i, f] of files.entries()) {
            assert(kept[i], `concurrent delete keeps released file ${i + 1}`)
            assert.deepEqual(await readFile(f), backup[i])
          }
        } finally {
          await payload.db.rollbackTransaction(bulk.transactionID!)
        }
      }
      const removed = await payload.delete({
        collection: 'media',
        where: { id: { in: doomed.map((m) => m.id) } },
        user: admin,
        overrideAccess: false,
      })
      assert.deepEqual(removed.errors, [], 'bulk delete of released images succeeds')
      assert.equal(removed.docs.length, 2)
      // Preview is private: this visitor has a share link.
      const visitor = await createLocalReq({}, payload)
      visitor.headers = new Headers({
        cookie: `${shareCookie}=${makeShareToken((await previewPolicy(payload)).epoch, 1).token}`,
      })
      const read = payload.collections.media.config.access.read!
      for (const m of doomed) {
        assert(existsSync(path.join('media', m.filename!)), `released file ${m.filename} is kept`)
        assert.equal(
          await read({
            req: visitor,
            data: { filename: m.filename },
            isReadingStaticFile: true,
          } as never),
          true,
          'Preview visitors can still load a deleted image the Preview shows',
        )
      }
      // A new upload with a deleted image's name gets its own name, so the release's file stays.
      const sameName = await payload.create({
        collection: 'media',
        data: { alt: 'Same name as a released file' },
        file: { data: pixel, name: doomed[0].filename!, size: 68, mimetype: 'image/png' },
      })
      doomed.push(sameName)
      assert.notEqual(sameName.filename, doomed[0].filename, 'a released filename is never reused')
    } finally {
      await payload.delete({ collection: 'pages', id: usesThem.id })
      for (const m of doomed)
        await payload.delete({ collection: 'media', id: m.id }).catch(() => {})
    }
  } finally {
    await payload.delete({ collection: 'pages', id: template.id })
    await payload.delete({ collection: 'forms', id: deliveryForm.id })
    await payload.delete({ collection: 'media', id: unused.id }).catch(() => {})
    await payload.delete({ collection: 'approved-facts', id: citableFact.id })
    await payload.delete({ collection: 'approved-facts', id: privateFact.id })
  }
  // Code previews (Vercel Preview builds of a site) are read-only, even for administrators and
  // writes that skip access control; the product demo opts out with DESIGNOS_PREVIEW_EDITING.
  const home = (await payload.find({ collection: 'pages', limit: 1, depth: 0 })).docs[0]
  const savedEnv = { vercel: process.env.VERCEL_ENV, editing: process.env.DESIGNOS_PREVIEW_EDITING }
  try {
    process.env.VERCEL_ENV = 'preview'
    delete process.env.DESIGNOS_PREVIEW_EDITING
    const write = () =>
      payload.update({
        collection: 'pages',
        id: home.id,
        data: { summary: home.summary },
        user: admin,
      })
    await assert.rejects(write(), /code preview/i)
    await assert.rejects(
      payload.update({
        collection: 'pages',
        id: home.id,
        data: { summary: home.summary },
        overrideAccess: true,
      }),
      /code preview/i,
    )
    await assert.rejects(
      payload.updateGlobal({ slug: 'site-settings', data: {}, user: admin }),
      /code preview/i,
    )
    await assert.rejects(
      changePublication(
        payload,
        admin,
        'preview',
        releaseID((await payload.findGlobal({ slug: 'publication', depth: 0 })).previewRelease),
      ),
      /code preview/i,
    )
    process.env.DESIGNOS_PREVIEW_EDITING = 'allow'
    await write()
  } finally {
    if (savedEnv.vercel === undefined) delete process.env.VERCEL_ENV
    else process.env.VERCEL_ENV = savedEnv.vercel
    if (savedEnv.editing === undefined) delete process.env.DESIGNOS_PREVIEW_EDITING
    else process.env.DESIGNOS_PREVIEW_EDITING = savedEnv.editing
  }
  // Nested pages: addresses follow parents; loops, the home page and over-deep nesting are refused;
  // moving a published page redirects it and every page beneath; releases record each path.
  {
    const s = `nest-${Date.now()}`
    const make = async (slug: string, parent?: number) =>
      payload.create({
        collection: 'pages',
        data: {
          title: slug,
          slug,
          summary: 'Nested page test.',
          _status: 'published',
          ...(parent ? { parent } : {}),
        },
      })
    // Field errors carry their message in the error's data.
    const refused = async (work: Promise<unknown>, text: RegExp) =>
      assert.rejects(work, (error: { message?: string; data?: unknown }) =>
        text.test(`${error.message} ${JSON.stringify(error.data ?? '')}`),
      )
    const top = await make(`${s}-top`)
    const other = await make(`${s}-other`)
    const child = await make(`${s}-child`, top.id)
    const grand = await make(`${s}-grand`, child.id)
    const made = [grand.id, child.id, top.id, other.id]
    try {
      const pathOf = async (id: number) =>
        (await payload.findByID({ collection: 'pages', id, depth: 0 })).path
      assert.equal(await pathOf(grand.id), `${s}-top/${s}-child/${s}-grand`)
      // A read that selects only the path still gets the whole of it.
      const picked = await payload.find({
        collection: 'pages',
        where: { id: { equals: child.id } },
        select: { path: true },
        depth: 0,
      })
      assert.equal(picked.docs[0].path, `${s}-top/${s}-child`)
      await refused(
        payload.update({ collection: 'pages', id: top.id, data: { parent: grand.id } }),
        /its own pages/,
      )
      await refused(
        payload.update({ collection: 'pages', id: top.id, data: { parent: top.id } }),
        /under itself/,
      )
      const home = (
        await payload.find({ collection: 'pages', where: { slug: { equals: 'home' } }, limit: 1 })
      ).docs[0]
      if (home)
        await refused(
          payload.update({ collection: 'pages', id: child.id, data: { parent: home.id } }),
          /home page/,
        )
      // A name the application owns at the top is fine further down.
      const reserved = await make('sitemap', other.id)
      made.unshift(reserved.id)
      assert.equal(await pathOf(reserved.id), `${s}-other/sitemap`)
      await refused(make('search'), /reserved/)

      // Moving a published page: it and the page beneath it redirect to their new addresses.
      await payload.update({ collection: 'pages', id: child.id, data: { parent: other.id } })
      assert.equal(await pathOf(grand.id), `${s}-other/${s}-child/${s}-grand`)
      const hops = await payload.find({
        collection: 'redirects',
        where: { from: { like: s } },
        pagination: false,
      })
      assert.deepEqual(hops.docs.map((r) => [r.from, r.to]).sort(), [
        [`/${s}-top/${s}-child`, `/${s}-other/${s}-child`],
        [`/${s}-top/${s}-child/${s}-grand`, `/${s}-other/${s}-child/${s}-grand`],
      ])
      for (const r of hops.docs) await payload.delete({ collection: 'redirects', id: r.id })

      // The release records the path each page has in it.
      const before = await payload.findGlobal({ slug: 'publication', depth: 0 })
      await changePublication(payload, admin, 'preview', releaseID(before.previewRelease))
      const after = await payload.findGlobal({ slug: 'publication', depth: 0 })
      releases.push(releaseID(after.previewRelease)!)
      const released = (
        await payload.findByID({
          collection: 'site-releases',
          id: releaseID(after.previewRelease)!,
        })
      ).snapshot as Snapshot
      const releasedGrand = released.collections.pages.find((p) => p.id === grand.id)
      assert.equal(releasedGrand?.path, `${s}-other/${s}-child/${s}-grand`)
    } finally {
      for (const id of made) await payload.delete({ collection: 'pages', id })
    }
  }

  console.log(
    'PASS: immutable releases, Preview/Live isolation, stale publication rejection, asset retention, released image replacement and deletion, media folders, AI permissions, enforced locks, private delivery settings and released-only uploads, private Preview files and read-only code previews; nested pages follow their parents, refuse loops and the home page, redirect when moved and are released with their paths.',
  )
} finally {
  const req = await createLocalReq({ user: admin, context: { policyApproval } }, payload)
  await payload.updateGlobal({ slug: 'site-settings', data: { protection: {} }, req })
  await payload.updateGlobal({
    slug: 'site-settings',
    data: { logo: originalSettings.logo || null, protection: originalSettings.protection || {} },
    req,
  })
  await payload.updateGlobal({
    slug: 'theme',
    data: { protection: { canvas: { state: 'default' } } },
    req,
  })
  await payload.updateGlobal({
    slug: 'theme',
    data: { canvas: original.canvas, accent: original.accent },
    req,
  })
  await payload.updateGlobal({
    slug: 'theme',
    data: { protection: original.protection || {} },
    req,
  })
  await payload.updateGlobal({
    slug: 'publication',
    data: {
      previewRelease: releaseID(state.previewRelease),
      liveRelease: releaseID(state.liveRelease),
    },
  })
  for (const id of releases) await payload.delete({ collection: 'site-releases', id })
  await payload.delete({ collection: 'users', id: ai.id })
  await payload.destroy()
}
process.exit(0)
