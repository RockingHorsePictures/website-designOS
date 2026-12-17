// Optimise end to end on a disposable database, with a stand-in for Anthropic's API: what it
// plans, one named batch of drafts written through the AI change log, FAQ answers only from
// Approved Facts, the 25-fix batch, pausing at the AI limit, one run at a time, and stopping.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'node:http'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: sharp } = await import('sharp')
const { default: config } = await import('../payload.config')
const { canOptimise, optimiseOverview, resumeOptimise, startOptimise, stepOptimise, stopOptimise } =
  await import('../src/lib/ai/optimise-run')
const { listAIChanges, undoAIChanges } = await import('../src/lib/ai-live/changes')
const { runAIRequest } = await import('../src/lib/ai-live/request')
const { suggestionsAIUser } = await import('../src/lib/ai/suggest-run')
const payload = await getPayload({ config })
const db = payload.db.drizzle

const stamp = Date.now()
const word = `zorbifex${stamp}`
const question = `How long does a ${word} project take?`
type Body = {
  system: { text: string }[]
  messages: { content: string | { type: string; text?: string }[] }[]
  output_config: { format: { schema: { required: string[] } } }
}
let calls = 0
function answer(body: Body) {
  const content = body.messages[0].content
  const kind = body.output_config.format.schema.required[0]
  if (kind === 'text') return { text: `A blue square for ${word}`, reason: 'Plain colour.' }
  const context = JSON.parse(String(content))
  const fact = context.approvedFacts[0]?.id
  const instructions = body.system[1].text
  switch (kind) {
    case 'options':
      return /search titles/.test(instructions)
        ? {
            options: [
              { text: `${word} brand identity for growing firms`, reason: 'Clear.', factIds: [] },
            ],
          }
        : {
            options: [
              {
                text: `${word} brand identity for growing companies: logos, guidelines and launch support, planned with you and delivered in a few weeks.`,
                reason: 'Gives a reason to click.',
                factIds: [],
              },
            ],
          }
    case 'items':
      return {
        items: [
          {
            question,
            answer: 'Most take six weeks.',
            reason: 'Asked by clients.',
            factIds: [fact],
          },
          {
            question: 'What colour is the office?',
            answer: 'Blue.',
            reason: 'Not asked by clients.',
            factIds: [fact],
          },
          {
            question: `How long is a ${word} project?`,
            answer: 'About a month.',
            reason: 'No fact behind it.',
            factIds: [],
          },
        ],
      }
    case 'links':
      return {
        links: context.candidates
          .slice(0, 5)
          .map((c: { ref: string }) => ({ ref: c.ref, anchor: 'related work', reason: 'Next.' })),
      }
  }
  return {}
}
// While `down`, the stand-in answers as an overloaded AI service.
let down = false
const server = createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    const body = JSON.parse(raw) as Body & { model: string }
    calls++
    res.setHeader('content-type', 'application/json')
    if (down) {
      res.statusCode = 529
      return res.end(
        JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Busy.' } }),
      )
    }
    res.end(
      JSON.stringify({
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: body.model,
        content: [{ type: 'text', text: JSON.stringify(answer(body)) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 2000, output_tokens: 150 },
      }),
    )
  })
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const env: Record<string, string> = {
  AI_ENABLED: 'true',
  AI_PROVIDER: 'anthropic',
  ANTHROPIC_API_KEY: 'test-only-key',
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
  AI_MODEL: '',
  AI_DAILY_LIMIT: '1000',
  AI_DAILY_BUDGET_USD: '20',
  AI_MONTHLY_BUDGET_USD: '50',
}
const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]))
Object.assign(process.env, env)

type Made = 'users' | 'services' | 'pages' | 'approved-facts' | 'media'
const made: { collection: Made; id: number }[] = []
const strategy = await payload.findGlobal({ slug: 'search-profile', depth: 0 })
const clearRuns = () => db.execute(sql`DELETE FROM designos_optimise_runs`)
const person = async (role: string) => {
  const user = await payload.create({
    collection: 'users',
    data: {
      name: `Optimise ${role}`,
      email: `optimise-${role}-${stamp}@example.test`,
      password: `pw-${stamp}-${role}-long-enough`,
      role,
    } as never,
  })
  made.push({ collection: 'users', id: user.id })
  return { ...user, collection: 'users' as const }
}
const draft = async (collection: 'pages' | 'services' | 'media', id: number) =>
  (await payload.findByID({
    collection,
    id,
    draft: true,
    depth: 0,
  } as never)) as unknown as Record<string, unknown>
const step = async (id: string) => (await stepOptimise(payload, editor as never, id)).run
// Cases run in order and build on each other.
let editor: Awaited<ReturnType<typeof person>>
let contributor: Awaited<ReturnType<typeof person>>
let page: { id: number }
let service: { id: number }
let image: { id: number }
let releases: number
let run: Awaited<ReturnType<typeof startOptimise>>
let batchId: string
let changes: Awaited<ReturnType<typeof listAIChanges>>

before(async () => {
  await db.execute(
    sql`DELETE FROM ai_usage WHERE key LIKE 'usd-%' OR key LIKE 'tokens-%' OR key LIKE 'daily:%'`,
  )
  await clearRuns()
  editor = await person('editor')
  contributor = await person('contributor')
  const fact = await payload.create({
    collection: 'approved-facts',
    data: {
      statement: `Projects take six weeks (${stamp})`,
      category: 'company',
      sourceNote: 'Project records',
      verification: 'verified',
    } as never,
  })
  made.push({ collection: 'approved-facts', id: fact.id })
  await payload.updateGlobal({
    slug: 'search-profile',
    data: {
      customerQuestions: [strategy.customerQuestions, question].filter(Boolean).join('\n'),
    } as never,
  })
  page = await payload.create({
    collection: 'pages',
    draft: true,
    data: {
      title: 'Studio',
      slug: `optimise-${stamp}`,
      summary: `About ${word}.`,
      _status: 'draft',
    } as never,
  })
  made.push({ collection: 'pages', id: page.id })
  service = await payload.create({
    collection: 'services',
    draft: true,
    data: { title: 'Identity', summary: `Short ${word}.`, _status: 'draft' } as never,
  })
  made.push({ collection: 'services', id: service.id })
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#336699' } })
    .png()
    .toBuffer()
  image = await payload.create({
    collection: 'media',
    data: { alt: '' } as never,
    file: { data: png, name: `optimise-${stamp}.png`, mimetype: 'image/png', size: png.length },
    context: { skipAI: true },
  })
  made.push({ collection: 'media', id: image.id })

  releases = (await payload.count({ collection: 'site-releases' })).totalDocs
})
after(async () => {
  await payload.updateGlobal({
    slug: 'search-profile',
    data: { customerQuestions: strategy.customerQuestions ?? '' } as never,
  })
  await clearRuns()
  await db.execute(
    sql`DELETE FROM designos_ai_changes WHERE actor = 'designos-ai-suggestions@connection.invalid'`,
  )
  await db.execute(sql`DELETE FROM designos_ai_batches`)
  for (const { collection, id } of made.reverse())
    await payload.delete({ collection, id, overrideAccess: true }).catch(() => undefined)
  await db.execute(
    sql`DELETE FROM ai_usage WHERE key LIKE 'usd-%' OR key LIKE 'tokens-%' OR key LIKE 'daily:%'`,
  )
  for (const [key, value] of Object.entries(saved))
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  server.closeAllConnections()
  server.close()
  await payload.destroy()
})

test('only editors may run Optimise; contributors keep the Suggest buttons only', async () => {
  assert.equal(canOptimise(editor), true)
  assert.equal(canOptimise(contributor), false, 'contributors keep the Suggest buttons only')
  assert.equal(canOptimise({ role: 'ai' }), false)
})

test('before anything runs, it lists what it would fix; a run is a batch of up to 25 or all', async () => {
  const before = await optimiseOverview(payload, editor as never)
  assert.equal(before.enabled, true)
  assert.ok(before.plan.alt >= 1, 'the image without a description')
  assert.ok(before.plan.description >= 2, 'the page and the service')
  assert.ok(before.plan.title >= 2, 'both titles are short')
  assert.ok(before.plan.faq >= 1, 'the unanswered question')
  assert.ok(before.plan.links >= 1, 'the service has no related links')
  assert.equal(before.run, null)
  await assert.rejects(startOptimise(payload, editor as never, 'most'), /up to 25, or all/)
})

test('the 25-fix batch steps until done, one run and one step at a time', async () => {
  // The 25-fix batch, stepping as the page does, until it is done.
  run = await startOptimise(payload, editor as never, 'batch')
  assert.match(run.name, /^Optimise, \d+ \w+ \d{4}$/)
  assert.equal(run.maxFixes, 25)
  await assert.rejects(
    startOptimise(payload, editor as never, 'all'),
    /already under way/,
    'one run at a time',
  )
  // A second step while one is under way is told to wait, not run twice.
  const [a, b] = await Promise.all([
    stepOptimise(payload, editor as never, run.id),
    stepOptimise(payload, editor as never, run.id),
  ])
  assert.equal([a, b].filter((r) => r.busy).length, 1)
  run = (await optimiseOverview(payload, editor as never)).run!
  for (let i = 0; run.status === 'running' && i < 200; i++) run = await step(run.id)
  assert.equal(run.status, 'done')
  assert.ok(run.fixed <= 25)
  assert.equal(run.position <= run.total, true)
  batchId = run.id
})

test('then everything that is left is fixed', async () => {
  if ((await optimiseOverview(payload, editor as never)).total) {
    run = await startOptimise(payload, editor as never, 'all')
    for (let i = 0; run.status === 'running' && i < 500; i++) run = await step(run.id)
    assert.equal(run.status, 'done')
  }
})

test('image descriptions, titles, descriptions and related links are drafted; FAQs only from Approved Facts', async () => {
  const img = await draft('media', image.id)
  assert.equal(img.alt, `A blue square for ${word}`)
  assert.equal(img.altSource, 'ai-draft', 'marked for a person to check')
  const svc = await draft('services', service.id)
  const seo = svc.seo as { title?: string; description?: string }
  assert.match(String(seo.title), new RegExp(word))
  assert.match(String(seo.description), /logos, guidelines/)
  assert.ok(
    ((svc.related as unknown[]) ?? []).length + ((svc.caseStudies as unknown[]) ?? []).length > 0,
  )
  assert.ok(
    ((svc.related as unknown[]) ?? []).length + ((svc.caseStudies as unknown[]) ?? []).length <= 3,
  )
  const pg = await draft('pages', page.id)
  const faq = (
    pg.composition as { content: { type: string; props: { items: { question: string }[] } }[] }
  ).content.find((s) => s.type === 'FAQ')
  assert.deepEqual(
    faq?.props.items.map((item) => item.question),
    [question],
    'only the question clients ask, answered from an Approved Fact',
  )
})

test('each run is one named batch in the AI change log, and nothing is published', async () => {
  // One named batch per run, in the AI change log, written by the suggestions account.
  changes = await listAIChanges(payload, null, 200, undefined, batchId)
  assert.ok(changes.length > 0)
  assert.ok(changes.every((c) => c.batch_id === batchId && c.batch_name?.startsWith('Optimise')))
  assert.ok(changes.every((c) => c.actor === 'designos-ai-suggestions@connection.invalid'))
  assert.ok(changes.every((c) => /^Optimise, started by Optimise editor: /.test(c.rationale ?? '')))
  // Nothing published: no Preview or Live release was made.
  assert.equal(
    (await payload.count({ collection: 'site-releases' })).totalDocs,
    releases,
    'Optimise never saves a Preview or publishes',
  )
})

test('one change of the batch can be undone', async () => {
  const one = changes.find((c) => c.collection === 'media' && c.doc_id === String(image.id))
  if (one) {
    const [undone] = await undoAIChanges(payload, editor as never, [one.id], {})
    assert.equal(undone.ok, true)
    assert.equal((await draft('media', image.id)).alt, '')
  }
})

test('a run pauses at the AI daily limit and continues', async () => {
  // Pausing at the AI's daily limit, and continuing.
  await payload.updateGlobal({
    slug: 'search-profile',
    data: {
      customerQuestions: [strategy.customerQuestions, question, `What does ${word} cost?`]
        .filter(Boolean)
        .join('\n'),
    } as never,
  })
  const left = await optimiseOverview(payload, editor as never)
  assert.ok(left.total > 0)
  run = await startOptimise(payload, editor as never, 'batch')
  process.env.AI_DAILY_LIMIT = '1'
  run = await step(run.id)
  assert.equal(run.status, 'paused')
  assert.equal(run.paused, 'limit')
  assert.equal(run.position, 0, 'the fix is tried again on Continue')
  process.env.AI_DAILY_LIMIT = '1000'
  run = await resumeOptimise(payload, run.id)
  assert.equal(run.status, 'running')
})

test('with the AI service down the run pauses with the error, writes nothing and retries on Continue', async () => {
  // The AI service down: the run pauses with the error, nothing is written, and the fix is tried
  // again on Continue.
  const changeCount = async () =>
    (
      (await db.execute(sql`SELECT count(*)::int AS n FROM designos_ai_changes`)) as unknown as {
        rows: { n: number }[]
      }
    ).rows[0].n
  const written = await changeCount()
  down = true
  run = await step(run.id)
  down = false
  assert.equal(run.status, 'paused')
  assert.equal(run.paused, 'error')
  assert.equal(run.position, 0, 'the fix is tried again on Continue')
  assert.equal(await changeCount(), written, 'nothing was written')
  run = await resumeOptimise(payload, run.id)
  assert.equal(run.status, 'running')
})

test('after Continue the run goes on, and a stopped run does nothing more', async () => {
  run = await step(run.id)
  assert.equal(run.position, 1)
  run = await stopOptimise(payload, run.id)
  assert.equal(run.status, 'stopped')
  run = await step(run.id)
  assert.equal(run.position, 1, 'a stopped run does nothing more')
})

test('an AI connection names its batch, and a batch name needs a batch id', async () => {
  const ai = await suggestionsAIUser(payload)
  await runAIRequest(
    payload,
    ai,
    {
      action: 'update',
      collection: 'services',
      id: service.id,
      data: { summary: `Named batch ${stamp}` },
      expectedUpdatedAt: String((await draft('services', service.id)).updatedAt),
      rationale: 'Tests a named batch.',
      batchId: `audit-${stamp}`,
      batchName: `Audit fixes ${stamp}`,
    },
    { readOnly: false, live: true },
  )
  const named = await listAIChanges(payload, null, 5, undefined, `audit-${stamp}`)
  assert.equal(named[0]?.batch_name, `Audit fixes ${stamp}`)
  await assert.rejects(
    runAIRequest(
      payload,
      ai,
      {
        action: 'update',
        collection: 'services',
        id: service.id,
        data: { summary: 'x' },
        rationale: 'No batch id.',
        batchName: 'Orphan',
      },
      { readOnly: false, live: true },
    ),
    /batchName needs a batchId/,
  )
  assert.ok(calls > 0)
})
