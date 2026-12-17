// AI suggestions end to end on a disposable database, with a stand-in for Anthropic's API: who
// may ask, what the AI is given, and accepting as a draft through the AI change log with Undo.
import assert from 'node:assert/strict'
import { after as afterAll, before as beforeAll, test } from 'node:test'
import { createServer } from 'node:http'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload, APIError } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const { suggest, acceptSuggestion } = await import('../src/lib/ai/suggest-run')
const { undoAIChange } = await import('../src/lib/ai-live/changes')
const { aiSpend } = await import('../src/lib/ai/budget')
const payload = await getPayload({ config })

// The stand-in answers by kind, using what it was given (so ids and sentences are real).
type Body = {
  model: string
  system: { text: string }[]
  messages: { content: string }[]
  output_config: { format: { schema: { required: string[] } } }
}
const asked: Body[] = []
let down = false
function answer(body: Body) {
  const context = JSON.parse(body.messages[0].content)
  const fact = context.approvedFacts[0]?.id
  const instructions = body.system[1].text
  switch (body.output_config.format.schema.required[0]) {
    case 'options':
      return /search titles/.test(instructions)
        ? {
            options: [
              {
                text: 'Brand identity design for growing companies',
                reason: 'Says who it is for.',
                factIds: [fact, 999999],
              },
            ],
          }
        : {
            options: [
              {
                text: 'Brand identity design for growing companies: logos, guidelines and launch support, planned with you and delivered in weeks.',
                reason: 'Gives a reason to click.',
                factIds: [],
              },
            ],
          }
    case 'items':
      return {
        items: [
          {
            question: 'How long does a brand identity project take?',
            answer: 'Most take six to eight weeks.',
            reason: 'A common question.',
            factIds: [],
          },
        ],
      }
    case 'links':
      return {
        links: [
          ...context.candidates.slice(0, 2).map((c: { ref: string }) => ({
            ref: c.ref,
            anchor: 'related work',
            reason: 'Useful next.',
          })),
          { ref: 'services:999999', anchor: 'made up', reason: 'Not a record.' },
        ],
      }
    case 'fields':
      return /Translate/.test(instructions)
        ? { fields: [{ field: 'title', value: 'Identité de marque (test)' }] }
        : {
            fields: [
              {
                field: 'serviceType',
                value: 'Brand identity design',
                reason: 'From the title.',
                factIds: [],
              },
              { field: 'claimsReviewed', value: 'true', reason: 'Not allowed.', factIds: [] },
            ],
          }
    case 'claims':
      return {
        claims: [
          {
            field: 'summary',
            sentence: 'We are the leading studio for suggestions.',
            verdict: 'prohibited',
            rewrite: 'We are a studio for suggestions.',
            reason: 'Prohibited claim.',
            factIds: [],
          },
          {
            field: 'summary',
            sentence: 'Founded in 2009 for suggestions.',
            verdict: 'supported',
            rewrite: '',
            reason: 'Fact.',
            factIds: [fact],
          },
          {
            field: 'summary',
            sentence: 'A sentence that is not there.',
            verdict: 'unsupported',
            rewrite: '',
            reason: 'Invented.',
            factIds: [],
          },
        ],
      }
  }
}
const server = createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    const body = JSON.parse(raw) as Body
    asked.push(body)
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
        usage: { input_tokens: 3000, output_tokens: 200 },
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
  AI_DAILY_BUDGET_USD: '5',
  AI_MONTHLY_BUDGET_USD: '50',
}
const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]))
Object.assign(process.env, env)

const stamp = Date.now()
const made: { collection: 'users' | 'services' | 'pages' | 'approved-facts'; id: number }[] = []
const person = async (role: string) => {
  const user = await payload.create({
    collection: 'users',
    data: {
      name: `Suggest ${role}`,
      email: `suggest-${role}-${stamp}@example.test`,
      password: `pw-${stamp}-${role}-long-enough`,
      role,
    } as never,
  })
  made.push({ collection: 'users', id: user.id })
  return { ...user, collection: 'users' as const }
}
const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
const strategy = await payload.findGlobal({ slug: 'search-profile', depth: 0 })
const args = (kind: string, extra: Record<string, unknown> = {}) => ({
  collection: 'services',
  id: service.id,
  kind,
  locale: 'en',
  ...extra,
})
const current = () =>
  payload.findByID({
    collection: 'services',
    id: service.id,
    draft: true,
    depth: 0,
  }) as unknown as Promise<Record<string, unknown>>
// Cases run in order and build on each other.
type Person = Awaited<ReturnType<typeof person>>
let editor: Person
let contributor: Person
let reviewer: Person
let fact: { id: number }
let service: { id: number }
let titleSuggestion: Extract<
  Awaited<ReturnType<typeof suggest>>,
  { status: 'ok' }
>['suggestions'][number]
let before: Record<string, unknown>
let after: Record<string, unknown>
let logged: { id: number; actor: string; rationale: string; fields: string[] }

beforeAll(async () => {
  await payload.db.drizzle.execute(
    sql`DELETE FROM ai_usage WHERE key LIKE 'usd-%' OR key LIKE 'tokens-%' OR key LIKE 'daily:%'`,
  )
  editor = await person('editor')
  contributor = await person('contributor')
  reviewer = await person('reviewer')
  fact = await payload.create({
    collection: 'approved-facts',
    data: {
      statement: `Founded in 2009 (${stamp})`,
      category: 'company',
      sourceNote: 'Companies House',
      verification: 'verified',
    } as never,
  })
  made.push({ collection: 'approved-facts', id: fact.id })
  await payload.updateGlobal({
    slug: 'search-profile',
    data: { prohibitedClaims: 'leading' } as never,
  })
  service = await payload.create({
    collection: 'services',
    draft: true,
    data: {
      title: `Suggest service ${stamp}`,
      summary: 'We are the leading studio for suggestions. Founded in 2009 for suggestions.',
      _status: 'draft',
    } as never,
  })
  made.push({ collection: 'services', id: service.id })
})
afterAll(async () => {
  await payload.updateGlobal({
    slug: 'site-settings',
    data: { languages: settings.languages ?? [] } as never,
  })
  await payload.updateGlobal({
    slug: 'search-profile',
    data: { prohibitedClaims: strategy.prohibitedClaims ?? '' } as never,
  })
  await payload.db.drizzle.execute(
    sql`DELETE FROM designos_ai_changes WHERE actor = 'designos-ai-suggestions@connection.invalid'`,
  )
  for (const { collection, id } of made.reverse())
    await payload.delete({ collection, id, overrideAccess: true }).catch(() => undefined)
  await payload.db.drizzle.execute(
    sql`DELETE FROM ai_usage WHERE key LIKE 'usd-%' OR key LIKE 'tokens-%' OR key LIKE 'daily:%'`,
  )
  for (const [key, value] of Object.entries(saved))
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  server.closeAllConnections()
  server.close()
  await payload.destroy()
})

test('only editors and contributors may ask; unknown fact ids are dropped', async () => {
  // Who may ask.
  await assert.rejects(
    suggest(payload, reviewer as never, args('title')),
    /editors and contributors/,
  )
  const titles = await suggest(payload, contributor as never, args('title'))
  assert.equal(titles.status, 'ok')
  assert.ok(titles.status === 'ok')
  assert.equal(titles.suggestions.length, 1)
  assert.deepEqual(titles.suggestions[0].factIds, [fact.id], 'unknown fact ids are dropped')
  assert.deepEqual(
    titles.facts.map((f) => f.id),
    [fact.id],
  )
  titleSuggestion = titles.suggestions[0]
})

test('the AI is given the record, verified facts, the strategy and structured output', async () => {
  // What the AI was given: the record, verified facts, the strategy, structured output.
  const request = asked.at(-1)!
  assert.equal(request.model, 'claude-opus-5-5')
  const context = JSON.parse(request.messages[0].content)
  assert.match(context.record.fields.summary, /leading studio/)
  assert.ok(context.approvedFacts.some((f: { id: number }) => f.id === fact.id))
  assert.deepEqual(context.strategy.prohibitedClaims, ['leading'])
})

test('accepting writes a draft through the AI change log', async () => {
  before = await current()
  const accepted = await acceptSuggestion(payload, editor as never, {
    ...args('title'),
    suggestion: titleSuggestion,
    expectedUpdatedAt: String(before.updatedAt),
  })
  after = await current()
  assert.equal(
    (after.seo as { title: string }).title,
    'Brand identity design for growing companies',
  )
  assert.equal(after._status, 'draft', 'accepted suggestions are drafts')
  assert.equal(accepted.updatedAt, after.updatedAt)
  const { rows } = await payload.db.drizzle.execute(
    sql`SELECT id, actor, rationale, fields FROM designos_ai_changes WHERE collection = 'services' AND doc_id = ${String(service.id)} ORDER BY id DESC LIMIT 1`,
  )
  logged = rows[0] as { id: number; actor: string; rationale: string; fields: string[] }
  assert.equal(logged.actor, 'designos-ai-suggestions@connection.invalid')
  assert.match(logged.rationale, new RegExp(`accepted by Suggest editor.*Facts: #${fact.id}`))
  assert.deepEqual(logged.fields, ['seo'])
})

test('a stale form is refused, so nobody’s save is overwritten', async () => {
  // A stale form is refused, so nobody's save is overwritten.
  const description = await suggest(payload, editor as never, args('description'))
  assert.ok(description.status === 'ok')
  await assert.rejects(
    acceptSuggestion(payload, editor as never, {
      ...args('description'),
      suggestion: description.suggestions[0],
      expectedUpdatedAt: String(before.updatedAt),
    }),
    /changed since you read it/,
  )
})

test('a suggestion sent back with a field the AI may not fill is refused', async () => {
  await assert.rejects(
    acceptSuggestion(payload, editor as never, {
      ...args('schema'),
      suggestion: {
        kind: 'schema',
        field: 'claimsReviewed',
        text: 'true',
        factIds: [],
        reason: '',
        locale: 'en',
        action: 'x',
      },
      expectedUpdatedAt: String(after.updatedAt),
    }),
    /no longer applies/,
  )
})

test('Undo restores what was accepted', async () => {
  const undone = await undoAIChange(payload, editor as never, Number(logged.id))
  assert.deepEqual(undone.restored, ['seo'])
  assert.notEqual(
    ((await current()).seo as { title?: string } | null)?.title,
    'Brand identity design for growing companies',
  )
})

test('structured data gaps: only allowed, empty fields', async () => {
  const schema = await suggest(payload, editor as never, args('schema'))
  assert.ok(schema.status === 'ok')
  assert.deepEqual(
    schema.suggestions.map((s) => s.field),
    ['serviceType'],
  )
  const now = await current()
  await acceptSuggestion(payload, editor as never, {
    ...args('schema'),
    suggestion: schema.suggestions[0],
    expectedUpdatedAt: String(now.updatedAt),
  })
  assert.equal((await current()).serviceType, 'Brand identity design')
})

test('claim check: a prohibited sentence is rewritten, a supported one linked to its fact, one not on the record dropped', async () => {
  // Claim check: a prohibited sentence rewritten, a supported one linked to its fact; a sentence
  // that isn't on the record is dropped.
  const claims = await suggest(payload, editor as never, args('claims'))
  assert.ok(claims.status === 'ok')
  assert.deepEqual(
    claims.suggestions.map((s) => s.verdict),
    ['prohibited', 'supported'],
  )
  let now = await current()
  await acceptSuggestion(payload, editor as never, {
    ...args('claims'),
    suggestion: claims.suggestions[0],
    expectedUpdatedAt: String(now.updatedAt),
  })
  now = await current()
  assert.equal(now.summary, 'We are a studio for suggestions. Founded in 2009 for suggestions.')
  await acceptSuggestion(payload, editor as never, {
    ...args('claims'),
    suggestion: claims.suggestions[1],
    expectedUpdatedAt: String(now.updatedAt),
  })
  assert.ok(((await current()).evidence as number[]).includes(fact.id))
})

test('links: listed records only, into Related', async () => {
  const links = await suggest(payload, editor as never, args('links'))
  assert.ok(links.status === 'ok')
  assert.ok(
    links.suggestions.length >= 1 && links.suggestions.every((s) => !s.ref?.endsWith(':999999')),
  )
  const toService = links.suggestions.find(
    (s) => s.field === 'related' || s.field === 'caseStudies',
  )
  if (toService) {
    const now = await current()
    await acceptSuggestion(payload, editor as never, {
      ...args('links'),
      suggestion: toService,
      expectedUpdatedAt: String(now.updatedAt),
    })
    assert.ok(
      ((await current())[toService.field] as number[]).includes(
        Number(toService.ref!.split(':')[1]),
      ),
    )
  }
})

test('FAQs on a page go into its FAQ section', async () => {
  const page = await payload.create({
    collection: 'pages',
    draft: true,
    data: {
      title: `Suggest page ${stamp}`,
      slug: `suggest-page-${stamp}`,
      _status: 'draft',
    } as never,
  })
  made.push({ collection: 'pages', id: page.id })
  const pageArgs = { collection: 'pages', id: page.id, kind: 'faq', locale: 'en' }
  const faqs = await suggest(payload, editor as never, pageArgs)
  assert.ok(faqs.status === 'ok')
  assert.equal(faqs.suggestions[0].field, 'composition')
  await acceptSuggestion(payload, editor as never, {
    ...pageArgs,
    suggestion: faqs.suggestions[0],
    expectedUpdatedAt: String(page.updatedAt),
  })
  const composed = (
    await payload.findByID({ collection: 'pages', id: page.id, draft: true, depth: 0 })
  ).composition as { content: { type: string; props: { items: unknown[] } }[] }
  assert.equal(composed.content.at(-1)?.type, 'FAQ')
  assert.deepEqual(composed.content.at(-1)?.props.items, [
    {
      question: 'How long does a brand identity project take?',
      answer: 'Most take six to eight weeks.',
    },
  ])
})

test('translation writes the other language only', async () => {
  await payload.updateGlobal({ slug: 'site-settings', data: { languages: ['fr'] } as never })
  const translation = await suggest(
    payload,
    editor as never,
    args('translate', { targetLocale: 'fr' }),
  )
  assert.ok(translation.status === 'ok')
  assert.equal(translation.suggestions[0].locale, 'fr')
  const now = await current()
  await acceptSuggestion(payload, editor as never, {
    ...args('translate'),
    suggestion: translation.suggestions[0],
    expectedUpdatedAt: String(now.updatedAt),
  })
  const french = await payload.findByID({
    collection: 'services',
    id: service.id,
    draft: true,
    depth: 0,
    locale: 'fr',
    fallbackLocale: false,
  })
  assert.equal(french.title, 'Identité de marque (test)')
  assert.equal((await current()).title, `Suggest service ${stamp}`)
})

test('with the AI service down asking fails without a refusal, writes and charges nothing, and works again after', async () => {
  // The AI service down: asking fails with an error that isn't a refusal of the request, which the
  // suggestions endpoint answers with "The AI service didn’t answer" (502). Nothing is written
  // and nothing is charged; when the service is back, suggestions work again.
  down = true
  const spent = (await aiSpend(payload)).day
  const untouched = await current()
  const failed = await suggest(payload, editor as never, args('title')).then(
    () => null,
    (error: unknown) => error,
  )
  assert.ok(failed instanceof Error && !(failed instanceof APIError), String(failed))
  assert.equal((await aiSpend(payload)).day, spent)
  assert.equal((await current()).updatedAt, untouched.updatedAt)
  down = false
  assert.equal((await suggest(payload, editor as never, args('title'))).status, 'ok')
})

test('at the budget suggestions pause without calling the AI; with AI off they are off', async () => {
  // At the budget, suggestions pause without calling the AI; with AI off, they are off.
  const calls = asked.length
  process.env.AI_DAILY_BUDGET_USD = '0.0001'
  assert.equal((await suggest(payload, editor as never, args('title'))).status, 'budget')
  process.env.AI_ENABLED = 'false'
  assert.equal((await suggest(payload, editor as never, args('title'))).status, 'off')
  assert.equal(asked.length, calls)
})
