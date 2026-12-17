// The AI bridge's reads, descriptions and batches on a disposable database: read options, what
// describe reports (field rules, locks, bespoke and built-in collections alike), and batches that
// are written together or not at all, logged as one batch.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload, createLocalReq } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const { runAIRequest } = await import('../src/lib/ai-live/request')
const { suggestionsAIUser } = await import('../src/lib/ai/suggest-run')
const { policyApproval } = await import('../src/cms/protection')
const payload = await getPayload({ config })

const stamp = `bridge${Date.now()}`
const admin = {
  ...(await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 }))
    .docs[0],
  collection: 'users' as const,
}
const ai = await suggestionsAIUser(payload)
const live = (input: Parameters<typeof runAIRequest>[2]) =>
  runAIRequest(payload, ai, input, { readOnly: false, live: true })
const created: number[] = []
let clientId: number | undefined
before(async () => {
  for (const n of [1, 2, 3])
    created.push(
      (
        await payload.create({
          collection: 'services',
          data: { title: `${stamp} ${n}`, slug: `${stamp}-${n}`, summary: `Summary ${n}.` },
          user: admin,
          draft: true,
        } as never)
      ).id as number,
    )
})
after(async () => {
  if (clientId) await payload.delete({ collection: 'clients', id: clientId, user: admin } as never)
  for (const id of created)
    await payload.delete({ collection: 'services', id, overrideAccess: true }).catch(() => null)
  await payload.destroy()
})
const mine = { slug: { like: stamp } }
// Cases run in order and build on each other.

// 1. Reads: limit, sort, select and depth, with totalDocs and hasNextPage.
test('reads take limit, sort, select and depth, and say how many there are', async () => {
  const page = (await live({
    action: 'read',
    collection: 'services',
    where: mine,
    limit: 2,
    sort: '-title',
    select: ['title'],
  })) as { docs: Record<string, unknown>[]; totalDocs: number; hasNextPage: boolean }
  assert.equal(page.totalDocs, 3)
  assert.equal(page.hasNextPage, true)
  assert.deepEqual(
    page.docs.map((d) => d.title),
    [`${stamp} 3`, `${stamp} 2`],
  )
  assert.ok(page.docs[0].id && page.docs[0].updatedAt, 'id and updatedAt always come back')
  assert.equal(page.docs[0].summary, undefined, 'only the selected fields')
  const one = (await live({
    action: 'read',
    collection: 'services',
    id: created[0],
    select: ['summary'],
  })) as Record<string, unknown>
  assert.equal(one.summary, 'Summary 1.')
  assert.equal(one.title, undefined)
  const shaped = (await live({
    action: 'read',
    collection: 'services',
    id: created[0],
    select: { summary: true },
  })) as Record<string, unknown>
  assert.equal(shaped.summary, 'Summary 1.')
  assert.equal(shaped.title, undefined)
  const nested = (await live({
    action: 'read',
    collection: 'pages',
    limit: 1,
    select: ['seo.title', 'seo.description', 'title'],
  })) as { docs: Record<string, unknown>[] }
  assert.ok(nested.docs.length, 'the seed has pages')
  assert.deepEqual(Object.keys(nested.docs[0].seo as object).sort(), ['description', 'title'])
})

test('reads refuse bad limits, depths, sorts and selects, and change no prototype', async () => {
  for (const [bad, message] of [
    [{ limit: 0 }, /limit must be/],
    [{ limit: 101 }, /limit must be/],
    [{ depth: 4 }, /depth must be/],
    [{ sort: 'title; drop' }, /sort takes/],
    [{ select: ['ok', 'not ok'] }, /select takes/],
    [{ select: ['__proto__.polluted'] }, /select takes/],
    [{ select: JSON.parse('{"__proto__": {"polluted": true}}') }, /select takes/],
    [{ select: { title: 'yes' } }, /select takes/],
    [{ select: ['seo.constructor.prototype.polluted'] }, /select takes/],
    [{ sort: '-__proto__' }, /sort takes/],
  ] as const)
    await assert.rejects(
      live({ action: 'read', collection: 'services', ...(bad as object) }),
      message,
    )
  assert.equal(({} as Record<string, unknown>).polluted, undefined, 'no prototype was changed')
})

// 2. Describe: what can be described, then one collection's fields and rules.
type Described = {
  kind: string
  ai: Record<string, boolean>
  schema: { properties: Record<string, Record<string, unknown>>; required?: string[] }
}
test('describe lists the content collections and globals, not accounts', async () => {
  const targets = (await live({ action: 'describe' })) as {
    collections: { slug: string }[]
    globals: { slug: string }[]
  }
  const slugs = targets.collections.map((c) => c.slug)
  for (const slug of ['pages', 'services', 'approved-facts', 'media', 'blocks', 'forms'])
    assert.ok(slugs.includes(slug), `${slug} can be described`)
  assert.ok(!slugs.includes('users'), 'accounts are not content')
  assert.ok(targets.globals.some((g) => g.slug === 'site-settings'))
})

test('describe gives each field’s schema and who may write it', async () => {
  const facts = (await live({ action: 'describe', collection: 'approved-facts' })) as Described
  assert.equal(facts.kind, 'collection')
  assert.deepEqual(facts.ai, {
    read: true,
    create: true,
    update: true,
    delete: false,
    publish: false,
  })
  const props = facts.schema.properties
  assert.equal(props.verification['x-ai-writable'], false, 'only a person verifies facts')
  assert.equal(props.citable['x-ai-writable'], false, 'only a person makes a fact citable')
  assert.deepEqual(props.verification.enum, ['pending', 'verified', 'rejected'])
  assert.equal(props.statement['x-ai-writable'], true)
  assert.equal(props.protection?.['x-ai-writable'] ?? false, false)
  const services = (await live({ action: 'describe', collection: 'services' })) as Described
  assert.ok(services.schema.required?.includes('title'))
  assert.equal(services.schema.properties.title['x-lockable'], true)
  assert.equal(services.schema.properties.title['x-protection'], undefined, 'no record, no state')
})

test('described with a record, each field shows its approval or lock, and a locked field is not writable', async () => {
  // With a record: each field's approval or lock; a locked field is not writable.
  const approvals = await createLocalReq({ user: admin, context: { policyApproval } }, payload)
  await payload.update({
    collection: 'services',
    id: created[0],
    data: { protection: { title: { state: 'locked' } } },
    req: approvals,
  })
  const locked = (await live({
    action: 'describe',
    collection: 'services',
    id: created[0],
  })) as Described & { record: { id: number } }
  assert.equal(locked.record.id, created[0])
  assert.equal(locked.schema.properties.title['x-protection'], 'locked')
  assert.equal(locked.schema.properties.title['x-ai-writable'], false)
  assert.equal(locked.schema.properties.summary['x-protection'], 'default')
})

test('describe covers built-in collections and globals, refuses accounts, and works with AI edits off', async () => {
  const pages = (await live({ action: 'describe', collection: 'pages' })) as Described
  assert.match(String(pages.schema.properties.composition.description), /validate_composition/)
  const settings = (await live({ action: 'describe', global: 'site-settings' })) as Described
  assert.equal(settings.kind, 'global')
  await assert.rejects(
    live({ action: 'describe', collection: 'users' }),
    /not available to the AI connection/,
  )
  // Describing is a read: allowed when AI edits are off.
  await runAIRequest(
    payload,
    ai,
    { action: 'describe', collection: 'services' },
    { readOnly: true, live: true },
  )
})

// 3. Batches: written together, each logged, as one batch.
const read = async (id: number) =>
  (await live({ action: 'read', collection: 'services', id })) as Record<string, unknown>
const batchId = `batch-${stamp}`

test('a batch is written together, each change logged in one batch', async () => {
  const done = (await live({
    action: 'batch',
    batchId,
    batchName: 'Two summaries and a client',
    rationale: 'Tidies the services named in the brief.',
    requestId: `req-${stamp}`,
    operations: [
      {
        action: 'update',
        collection: 'services',
        id: created[1],
        data: { summary: 'Batch two.' },
        expectedUpdatedAt: String((await read(created[1])).updatedAt),
      },
      {
        action: 'update',
        collection: 'services',
        id: created[2],
        data: { summary: 'Batch three.' },
        expectedUpdatedAt: String((await read(created[2])).updatedAt),
        rationale: 'Its own reason.',
      },
      { action: 'create', collection: 'clients', data: { name: `Client ${stamp}` } },
    ],
  })) as { results: Record<string, unknown>[] }
  assert.equal(done.results.length, 3)
  assert.equal((await read(created[1])).summary, 'Batch two.')
  clientId = done.results[2].id as number
  const logged = (
    (await payload.db.drizzle.execute(
      sql`SELECT doc_id, rationale, request_id FROM designos_ai_changes WHERE batch_id = ${batchId} ORDER BY id`,
    )) as unknown as { rows: { doc_id: string; rationale: string; request_id: string }[] }
  ).rows
  assert.deepEqual(
    logged.map((r) => [r.doc_id, r.rationale, r.request_id]),
    [
      [String(created[1]), 'Tidies the services named in the brief.', `req-${stamp}-1`],
      [String(created[2]), 'Its own reason.', `req-${stamp}-2`],
      [String(clientId), 'Tidies the services named in the brief.', `req-${stamp}-3`],
    ],
  )
})

test('a batch sent again (a retry after a timeout) applies nothing twice', async () => {
  // Sent again (a retry after a timeout): nothing is applied twice.
  await live({
    action: 'batch',
    batchId,
    rationale: 'Tidies the services named in the brief.',
    requestId: `req-${stamp}`,
    operations: [
      { action: 'update', collection: 'services', id: created[1], data: { summary: 'x' } },
      { action: 'update', collection: 'services', id: created[2], data: { summary: 'x' } },
      { action: 'create', collection: 'clients', data: { name: `Client ${stamp}` } },
    ],
  })
  const clients = await payload.find({
    collection: 'clients',
    where: { name: { equals: `Client ${stamp}` } },
    draft: true,
  })
  assert.equal(clients.totalDocs, 1, 'the retry created nothing')
  assert.equal((await read(created[1])).summary, 'Batch two.')
})

test('batches are all or nothing: a refusal anywhere saves none of it, and says which operation', async () => {
  // All or nothing: a refusal anywhere saves none of it, and says which operation.
  const readAt = String((await read(created[1])).updatedAt)
  const stale = live({
    action: 'batch',
    rationale: 'Two more summaries.',
    operations: [
      {
        action: 'update',
        collection: 'services',
        id: created[1],
        data: { summary: 'Never saved.' },
        expectedUpdatedAt: readAt,
      },
      {
        action: 'update',
        collection: 'services',
        id: created[2],
        data: { summary: 'Never saved either.' },
        expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
      },
    ],
  })
  await assert.rejects(stale, /Operation 2: This changed since you read it/)
  assert.equal((await read(created[1])).summary, 'Batch two.', 'operation 1 was rolled back')
  await assert.rejects(
    live({
      action: 'batch',
      rationale: 'A locked title.',
      operations: [
        {
          action: 'update',
          collection: 'services',
          id: created[2],
          data: { summary: 'Rolled back.' },
          expectedUpdatedAt: String((await read(created[2])).updatedAt),
        },
        {
          action: 'update',
          collection: 'services',
          id: created[0],
          data: { title: 'Locked?' },
          expectedUpdatedAt: String((await read(created[0])).updatedAt),
        },
      ],
    }),
    /Operation 2: .*locked/,
  )
  assert.equal((await read(created[2])).summary, 'Batch three.')
})

test('batches refuse too few or too many operations, other actions, accounts, a missing rationale, and AI edits off', async () => {
  for (const [operations, message] of [
    [[], /1 to 25 operations/],
    [
      Array.from({ length: 26 }, () => ({ action: 'create', collection: 'clients', data: {} })),
      /1 to 25 operations/,
    ],
    [[{ action: 'upload', collection: 'media', data: {} }], /Operation 1: a batch holds create/],
    [[{ action: 'create', collection: 'users', data: {} }], /Operation 1: This target/],
  ] as const)
    await assert.rejects(
      live({ action: 'batch', rationale: 'Test.', operations: operations as never }),
      message,
    )
  await assert.rejects(
    live({
      action: 'batch',
      operations: [{ action: 'create', collection: 'clients', data: { name: 'x' } }],
    }),
    /Operation 1: live-site writes need a rationale/,
  )
  await assert.rejects(
    runAIRequest(
      payload,
      ai,
      { action: 'batch', rationale: 'Off.', operations: [] },
      { readOnly: true, live: true },
    ),
    /switched off/,
  )
})
