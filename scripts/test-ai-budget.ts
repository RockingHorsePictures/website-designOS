// Runtime AI spend caps on a disposable database: reservations are atomic across concurrent
// requests, settle to what a call cost, and pause AI at the daily or monthly cap. When the AI
// service is down, uploads still work and a failed call is charged only what it may have cost.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const { reserveAISpend, settleAISpend, aiSpend } = await import('../src/lib/ai/budget')
const { describeImage } = await import('../src/lib/ai/spend')
const { aiProvider } = await import('../src/lib/ai/runtime')
const { AIProviderError } = await import('../src/lib/ai/providers')
const { mediaDescription } = await import('../src/cms/hooks/media')
const payload = await getPayload({ config })

// A stand-in for Anthropic's API, answering every request with a short description; or, while
// `failing` is set, answering with a server error, hanging up, or answering with nonsense.
const requests: Record<string, unknown>[] = []
let failing: '' | 'error' | 'hang-up' | 'nonsense' = ''
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (chunk) => (body += chunk))
  req.on('end', () => {
    requests.push(JSON.parse(body))
    if (failing === 'hang-up') return req.socket.destroy()
    res.setHeader('content-type', 'application/json')
    if (failing === 'error') {
      res.statusCode = 500
      return res.end(
        JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'Down.' } }),
      )
    }
    res.end(
      JSON.stringify({
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [
          {
            type: 'text',
            text: failing ? 'Not JSON.' : '{"text":"A studio desk","reason":"Check it."}',
          },
        ],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 2000, output_tokens: 100 },
      }),
    )
  })
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = (server.address() as { port: number }).port
const env = {
  AI_ENABLED: 'true',
  AI_PROVIDER: 'anthropic',
  ANTHROPIC_API_KEY: 'test-only-key',
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
  AI_MODEL: '',
  AI_DAILY_LIMIT: '1000',
  AI_DAILY_BUDGET_USD: '0.10',
  AI_MONTHLY_BUDGET_USD: '0.15',
}
const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]))
Object.assign(process.env, env)
const day1 = new Date('2031-03-10T12:00:00Z')
const day2 = new Date('2031-03-11T12:00:00Z')
const day3 = new Date('2031-03-12T12:00:00Z')
const clear = () =>
  payload.db.drizzle.execute(
    sql`DELETE FROM ai_usage WHERE key LIKE '%2031-03%' OR key LIKE ${`%${new Date().toISOString().slice(0, 7)}%`}`,
  )
after(async () => {
  await clear()
  for (const [key, value] of Object.entries(saved))
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  server.closeAllConnections()
  server.close()
  await payload.destroy()
})
const image = { base64: Buffer.from('test').toString('base64'), mimeType: 'image/png' }
const today = async () => (await aiSpend(payload)).day
const describe = () => describeImage(payload, { image, context: 'Studio', approvedFacts: [] })
// Cases run in order and build on each other.
let estimate: number

test('a reservation that would pass the daily cap is refused; settling to the real cost frees the rest', async () => {
  await clear()
  // Day 1: $0.06 held; a second $0.06 would pass the $0.10 daily cap.
  const first = await reserveAISpend(payload, 60_000, day1)
  assert.ok(first)
  assert.equal(await reserveAISpend(payload, 60_000, day1), null)
  // Settling to the real $0.02 frees the rest.
  await settleAISpend(payload, first, 20_000, 500)
  assert.ok(await reserveAISpend(payload, 60_000, day1))
  const spend = await aiSpend(payload, day1)
  assert.equal(spend.day, 80_000)
  assert.equal(spend.month, 80_000)
  assert.equal(spend.tokensDay, 500)
  assert.deepEqual(spend.caps, { day: 100_000, month: 150_000 })
})

test('a reservation that would pass the monthly cap is refused and leaves the day untouched', async () => {
  // Day 2: the month is at $0.08; $0.06 fits, a further $0.02 would pass $0.15 and leaves the
  // day's counter untouched.
  assert.ok(await reserveAISpend(payload, 60_000, day2))
  assert.equal(await reserveAISpend(payload, 20_000, day2), null)
  const spend = await aiSpend(payload, day2)
  assert.equal(spend.day, 60_000)
  assert.equal(spend.month, 140_000)
})

test('concurrent reservations never pass the cap', async () => {
  // Concurrent requests never pass the cap: with $0.01 left this month, one of 20 succeeds.
  const results = await Promise.all(
    Array.from({ length: 20 }, () => reserveAISpend(payload, 10_000, day3)),
  )
  assert.equal(results.filter(Boolean).length, 1)
  assert.equal((await aiSpend(payload, day3)).month, 150_000)
  await clear()
})

test('a full description holds the estimate, then settles to what the call cost', async () => {
  const described = await describeImage(payload, { image, context: 'Studio', approvedFacts: [] })
  assert.equal(described.status, 'ok')
  assert.equal(described.status === 'ok' && described.result.text, 'A studio desk')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].model, 'claude-opus-5-5')
  const spend = await aiSpend(payload)
  assert.equal(spend.day, 2000 * 4 + 100 * 20)
  assert.equal(spend.tokensDay, 2100)
})

test('at the cap, AI pauses without calling the provider', async () => {
  process.env.AI_DAILY_BUDGET_USD = '0.01'
  assert.equal(
    (await describeImage(payload, { image, context: '', approvedFacts: [] })).status,
    'budget',
  )
  assert.equal(requests.length, 1)
})

test('an upload too large to describe uses no AI call and no spend', async () => {
  // An upload too large to describe (over 8 MB) uses no AI call and no spend: the size is checked
  // before anything is reserved.
  process.env.AI_DAILY_BUDGET_USD = '0.10'
  const calls = async () =>
    Number(
      (
        (await payload.db.drizzle.execute(
          sql`SELECT coalesce(sum(count), 0) AS n FROM ai_usage WHERE key LIKE 'daily:%'`,
        )) as unknown as { rows: { n: string }[] }
      ).rows[0].n,
    )
  const before = { calls: await calls(), spend: (await aiSpend(payload)).day }
  const large = await mediaDescription({
    data: {},
    originalDoc: undefined,
    req: {
      file: { data: Buffer.alloc(8_000_001), mimetype: 'image/png', name: 'large.png' },
      context: {},
      payload,
      user: { role: 'admin' },
    },
  } as never)
  assert.equal((large as { altSource?: string }).altSource, 'needs-review')
  assert.equal(requests.length, 1)
  assert.deepEqual({ calls: await calls(), spend: (await aiSpend(payload)).day }, before)
})

// The AI service down. A call answered with an error costs nothing, after the SDK's retries. A
// call that got no answer may still have been billed, so its estimate stays spent. One answered
// with nonsense is charged what it used.
test('with the AI service down, a call answered with an error costs nothing, after three tries', async () => {
  process.env.AI_DAILY_BUDGET_USD = '5'
  process.env.AI_MONTHLY_BUDGET_USD = '50'
  await clear()
  estimate = aiProvider().altTextCost!
  failing = 'error'
  const sent = requests.length
  await assert.rejects(describe(), AIProviderError)
  assert.equal(requests.length - sent, 3, 'tried three times')
  assert.equal(await today(), 0, 'an error answer costs nothing')
})

test('a call that got no answer may have been billed, so its estimate stays spent', async () => {
  failing = 'hang-up'
  const sent = requests.length
  await assert.rejects(describe(), AIProviderError)
  assert.equal(requests.length - sent, 3)
  assert.equal(await today(), estimate, 'no answer: the estimate stays spent')
})

test('a call answered with nonsense is charged what it used', async () => {
  failing = 'nonsense'
  await assert.rejects(describe(), AIProviderError)
  assert.equal(await today(), estimate + 2000 * 4 + 100 * 20, 'nonsense: what it used')
})

test('an upload while the service is down is saved, without a description, for a person to write', async () => {
  failing = 'error'
  const admin = (
    await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 })
  ).docs[0]
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  const sent = requests.length
  const uploaded = await payload.create({
    collection: 'media',
    data: {},
    file: { data: png, name: `ai-down-${Date.now()}.png`, size: png.length, mimetype: 'image/png' },
    user: { ...admin, collection: 'users' },
    overrideAccess: false,
  })
  try {
    assert.equal(requests.length - sent, 3, 'the description was tried')
    assert.equal(uploaded.alt ?? '', '')
    assert.equal(uploaded.altSource, 'needs-review')
  } finally {
    await payload.delete({ collection: 'media', id: uploaded.id, overrideAccess: true })
  }
})

test('once the service is back, descriptions work again', async () => {
  failing = ''
  assert.equal((await describe()).status, 'ok')
})
