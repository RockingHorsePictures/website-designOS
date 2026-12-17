// The publishing path, Edits → Preview → Live, for every collection and global a release carries
// (src/lib/releases.ts), on a disposable database. A change in each shows as an edit naming exactly
// the field that changed, with its old and new value; moves to the Preview when the Preview is
// saved, leaving Live alone; reaches Live when published; and comes off Live again when the earlier
// Live is restored. A collection or global added to releases without a case here fails the test.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const { changePublication, currentSnapshot, releaseCollections, releaseGlobals, releaseID } =
  await import('../src/lib/releases')
const { siteState } = await import('../src/lib/site-state')
const payload = await getPayload({ config })

type Doc = Record<string, unknown> & { id: number }
// A value as JSON with its keys in order, so stored and released copies compare equal.
const stable = (value: unknown): string | undefined =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  )
type Target = { area: 'collection' | 'global'; slug: string; id?: string; field: string }
const stamp = Date.now()
const admin = {
  ...(await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 }))
    .docs[0],
  collection: 'users' as const,
}
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const font = readFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
)
const made: [string, number][] = []
const make = async (collection: string, data: Record<string, unknown>, file?: object) => {
  const doc = (await payload.create({
    collection: collection as 'clients',
    data: data as never,
    ...(file ? { file: file as never } : {}),
    overrideAccess: true,
  })) as unknown as Doc
  made.unshift([collection, doc.id])
  return doc
}
const publication = await payload.findGlobal({ slug: 'publication', depth: 0 })
const started = {
  preview: releaseID(publication.previewRelease),
  live: releaseID(publication.liveRelease),
}
const globals = Object.fromEntries(
  await Promise.all(
    releaseGlobals.map(async (slug) => [slug, await payload.findGlobal({ slug, depth: 0 })]),
  ),
) as Record<string, Record<string, unknown>>
const publish = async (action: 'preview' | 'publish') => {
  const now = await payload.findGlobal({ slug: 'publication', depth: 0 })
  await changePublication(payload, admin, action, releaseID(now.previewRelease))
}

after(async () => {
  // The globals as they were, the records gone, and Preview and Live as they were.
  for (const slug of releaseGlobals) {
    const { id: _id, updatedAt: _u, createdAt: _c, globalType: _g, ...data } = globals[slug]
    void [_id, _u, _c, _g]
    await payload
      .updateGlobal({ slug: slug as 'theme', data: data as never, overrideAccess: true })
      .catch((error) => console.error(`Restoring ${slug}:`, error))
  }
  for (const [collection, id] of made)
    await payload.delete({ collection: collection as 'clients', id, overrideAccess: true })
  await payload.updateGlobal({
    slug: 'publication',
    data: { previewRelease: started.preview, liveRelease: started.live } as never,
    overrideAccess: true,
  })
  await payload.destroy()
})

// What changes in each, and to what.
const collectionChanges: Record<string, [string, string]> = {
  pages: ['summary', 'The page after.'],
  posts: ['summary', 'The post after.'],
  categories: ['description', 'The category after.'],
  blocks: ['title', `Publishing block after ${stamp}`],
  forms: ['submitLabel', 'Send after'],
  'case-studies': ['summary', 'The case after.'],
  services: ['summary', 'The service after.'],
  'team-members': ['role', 'Role after'],
  clients: ['name', `Publishing client after ${stamp}`],
  media: ['caption', 'Caption after'],
  fonts: ['name', `Publishing after ${stamp}`],
  redirects: ['reason', 'Reason after'],
}
type Snapshot = NonNullable<Awaited<ReturnType<typeof currentSnapshot>>>
type State = Awaited<ReturnType<typeof siteState>>
// Cases run in order and build on each other.
let globalChanges: Record<string, [string, unknown]>
let records: Record<string, Doc>
let before: Snapshot
let baseline: ReturnType<typeof releaseID>
const targets: Target[] = []
const valueIn = (snapshot: Snapshot, t: Target) => {
  const doc =
    t.area === 'global'
      ? (snapshot.globals as Record<string, Record<string, unknown>>)[t.slug]
      : (snapshot.collections as Record<string, Doc[]>)[t.slug].find((d) => String(d.id) === t.id)
  assert.ok(doc, `${t.slug}${t.id ? ` #${t.id}` : ''} is in the release`)
  return stable(doc[t.field])
}
const changeOf = (list: State['edits'], t: Target) =>
  list.find((c) => c.area === t.area && c.slug === t.slug && (t.id ? c.id === t.id : true))
const expected = (t: Target) =>
  t.area === 'global' ? globalChanges[t.slug][1] : collectionChanges[t.slug][1]

test(`there is a case for every collection (${releaseCollections.length}) and global (${releaseGlobals.length}) a release carries`, () => {
  const navigation = globals.navigation.primary as Record<string, unknown>[]
  assert.ok(navigation?.length, 'the seeded site has a main menu')
  globalChanges = {
    theme: ['bodyWeight', globals.theme.bodyWeight === '500' ? '400' : '500'],
    'site-settings': ['footerText', `Footer after ${stamp}`],
    navigation: [
      'primary',
      navigation.map((item, i) => (i ? item : { ...item, label: `Menu after ${stamp}` })),
    ],
    // Releases carry only the crawler policy of the search strategy; the rest stays private.
    'search-profile': ['allowTrainingCrawlers', !globals['search-profile'].allowTrainingCrawlers],
  }
  assert.deepEqual(
    Object.keys(collectionChanges).sort(),
    [...releaseCollections].sort(),
    'a case for every collection a release carries',
  )
  assert.deepEqual(
    Object.keys(globalChanges).sort(),
    [...releaseGlobals].sort(),
    'a case for every global a release carries',
  )
})

test('a record in each collection, each used by released content, and everything on Live to start with', async () => {
  // A record in each collection, each used by released content (releases carry only the uploads
  // that content uses: the image is on the page, the font in the theme).
  const image = await make(
    'media',
    { alt: `Publishing ${stamp}` },
    {
      data: png,
      name: `publishing-${stamp}.png`,
      mimetype: 'image/png',
      size: png.length,
    },
  )
  const typeface = await make(
    'fonts',
    {
      name: `Publishing ${stamp}`,
      weightFrom: 100,
      weightTo: 900,
      style: 'normal',
      metrics: { font: 'Arial', sizeAdjust: 1, ascent: 1, descent: 1, lineGap: 1 },
    },
    { data: font, name: `publishing-${stamp}.woff2`, mimetype: 'font/woff2', size: font.length },
  )
  const words = (kind: string) => ({
    title: `Publishing ${kind} ${stamp}`,
    slug: `publishing-${kind}-${stamp}`,
    summary: `The ${kind} before.`,
    _status: 'published',
  })
  records = {
    media: image,
    fonts: typeface,
    pages: await make('pages', {
      ...words('page'),
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Media',
            props: {
              id: 'art',
              media: { image: image.id, alt: '', decorative: false },
              caption: 'Publishing',
              size: 'content',
            },
          },
        ],
      },
    }),
    posts: await make('posts', words('post')),
    categories: await make('categories', {
      title: `Publishing ${stamp}`,
      slug: `publishing-${stamp}`,
      description: 'The category before.',
    }),
    blocks: await make('blocks', {
      title: `Publishing block ${stamp}`,
      composition: { root: { props: {} }, content: [] },
    }),
    forms: await make('forms', { title: `Publishing form ${stamp}`, submitLabel: 'Send before' }),
    'case-studies': await make('case-studies', words('case')),
    services: await make('services', words('service')),
    'team-members': await make('team-members', {
      name: `Publishing ${stamp}`,
      slug: `publishing-person-${stamp}`,
      role: 'Role before',
    }),
    clients: await make('clients', { name: `Publishing client ${stamp}` }),
    redirects: await make('redirects', {
      from: `/publishing-${stamp}`,
      to: '/',
      reason: 'Reason before',
    }),
  }
  await payload.updateGlobal({
    slug: 'theme',
    data: { bodyFont: 'custom', bodyFontFiles: [typeface.id] } as never,
    overrideAccess: true,
  })

  // Everything on Live to start with.
  await publish('preview')
  await publish('publish')
  const state = await siteState(payload)
  assert.equal(state.state, 'live', JSON.stringify(state.edits.slice(0, 3)))
  before = (await currentSnapshot(payload, 'live'))!
  baseline = releaseID((await payload.findGlobal({ slug: 'publication' })).liveRelease)
})

test('Edits: one change in each is listed, naming exactly its field, with the old and new text', async () => {
  // One change in each.
  for (const [slug, [field, value]] of Object.entries(collectionChanges)) {
    await payload.update({
      collection: slug as 'clients',
      id: records[slug].id,
      data: { [field]: value } as never,
      overrideAccess: true,
    })
    targets.push({ area: 'collection', slug, id: String(records[slug].id), field })
  }
  for (const [slug, [field, value]] of Object.entries(globalChanges)) {
    await payload.updateGlobal({
      slug: slug as 'theme',
      data: {
        [field]: value,
        ...(slug === 'search-profile' && { companyDescription: `Private ${stamp}` }),
      } as never,
      overrideAccess: true,
    })
    targets.push({ area: 'global', slug, field })
  }
  // Edits: each change is listed, naming exactly its field, with the old and new text.
  const state = await siteState(payload)
  assert.equal(state.state, 'edits')
  for (const t of targets) {
    const change = changeOf(state.edits, t)
    assert.ok(change, `${t.slug} is listed as an edit`)
    assert.equal(change.kind, 'changed')
    assert.deepEqual(
      change.fields.map((f) => f.field),
      [t.field],
      `${t.slug}: only ${t.field} changed`,
    )
    if (typeof expected(t) === 'string') {
      assert.equal(change.fields[0].after, expected(t))
      // The old value is shown when it was text.
      const old = JSON.parse(valueIn(before, t) ?? 'null')
      assert.equal(change.fields[0].before, typeof old === 'string' ? old : undefined)
    }
  }
  assert.equal(state.edits.length, targets.length, 'nothing else is listed')
  assert.equal(state.unreleased.length, 0)
})

test('saved to the Preview: no edits left; the Preview has each change; Live still has none', async () => {
  await publish('preview')
  const state = await siteState(payload)
  assert.equal(state.state, 'preview')
  assert.equal(state.edits.length, 0)
  for (const t of targets) assert.ok(changeOf(state.unreleased, t), `${t.slug} is in Preview`)
  assert.equal(state.unreleased.length, targets.length)
  const preview = (await currentSnapshot(payload, 'preview'))!
  const live = (await currentSnapshot(payload, 'live'))!
  assert.deepEqual(
    Object.keys(preview.globals['search-profile']).sort(),
    ['allowAnswerEngines', 'allowSearchCrawlers', 'allowTrainingCrawlers'],
    'the private search strategy is not released',
  )
  for (const t of targets) {
    assert.equal(valueIn(preview, t), stable(expected(t)), `${t.slug} in the Preview`)
    assert.equal(valueIn(live, t), valueIn(before, t), `${t.slug} unchanged on Live`)
  }
})

test('published: Live shows everything saved', async () => {
  await publish('publish')
  const state = await siteState(payload)
  assert.equal(state.state, 'live')
  assert.equal(state.unreleased.length, 0)
  assert.equal(state.sinceLive.length, 0)
  const live = (await currentSnapshot(payload, 'live'))!
  for (const t of targets) assert.equal(valueIn(live, t), stable(expected(t)), `${t.slug} on Live`)
})

test('rolled back: the earlier Live again, and each record is shown as changed since Live', async () => {
  const now = releaseID((await payload.findGlobal({ slug: 'publication' })).liveRelease)
  await changePublication(payload, admin, 'restore', now, baseline)
  const live = (await currentSnapshot(payload, 'live'))!
  for (const t of targets)
    assert.equal(valueIn(live, t), valueIn(before, t), `${t.slug} back on Live`)
  const state = await siteState(payload)
  for (const t of targets.filter((t) => t.area === 'collection'))
    assert.ok(
      state.sinceLive.some((s) => s.key === `${t.slug}:${t.id}` && s.kind === 'changed'),
      `${t.slug} is changed since Live`,
    )
})
