// Runtime AI spend caps on a disposable database: reservations are atomic across concurrent
// requests, settle to what a call cost, and pause AI at the daily or monthly cap.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const { reserveAISpend, settleAISpend, aiSpend } = await import('../src/lib/ai/budget')
const { describeImage } = await import('../src/lib/ai/spend')
const { mediaDescription } = await import('../src/cms/hooks/media')
const payload = await getPayload({ config })

// A stand-in for Anthropic's API, answering every request with a short description.
const requests: Record<string, unknown>[] = []
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (chunk) => (body += chunk))
  req.on('end', () => {
    requests.push(JSON.parse(body))
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [{ type: 'text', text: '{"text":"A studio desk","reason":"Check it."}' }],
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
try {
  await clear()
  // Day 1: $0.06 held; a second $0.06 would pass the $0.10 daily cap.
  const first = await reserveAISpend(payload, 60_000, day1)
  assert.ok(first)
  assert.equal(await reserveAISpend(payload, 60_000, day1), null)
  // Settling to the real $0.02 frees the rest.
  await settleAISpend(payload, first, 20_000, 500)
  assert.ok(await reserveAISpend(payload, 60_000, day1))
  let spend = await aiSpend(payload, day1)
  assert.equal(spend.day, 80_000)
  assert.equal(spend.month, 80_000)
  assert.equal(spend.tokensDay, 500)
  assert.deepEqual(spend.caps, { day: 100_000, month: 150_000 })
  // Day 2: the month is at $0.08; $0.06 fits, a further $0.02 would pass $0.15 and leaves the
  // day's counter untouched.
  assert.ok(await reserveAISpend(payload, 60_000, day2))
  assert.equal(await reserveAISpend(payload, 20_000, day2), null)
  spend = await aiSpend(payload, day2)
  assert.equal(spend.day, 60_000)
  assert.equal(spend.month, 140_000)
  // Concurrent requests never pass the cap: with $0.01 left this month, one of 20 succeeds.
  const results = await Promise.all(
    Array.from({ length: 20 }, () => reserveAISpend(payload, 10_000, day3)),
  )
  assert.equal(results.filter(Boolean).length, 1)
  assert.equal((await aiSpend(payload, day3)).month, 150_000)
  await clear()

  // A full description: the estimate is held, then replaced by what the call cost.
  const image = { base64: Buffer.from('test').toString('base64'), mimeType: 'image/png' }
  const described = await describeImage(payload, { image, context: 'Studio', approvedFacts: [] })
  assert.equal(described.status, 'ok')
  assert.equal(described.status === 'ok' && described.result.text, 'A studio desk')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].model, 'claude-opus-5-5')
  spend = await aiSpend(payload)
  assert.equal(spend.day, 2000 * 4 + 100 * 20)
  assert.equal(spend.tokensDay, 2100)
  // At the cap, AI pauses without calling the provider.
  process.env.AI_DAILY_BUDGET_USD = '0.01'
  assert.equal(
    (await describeImage(payload, { image, context: '', approvedFacts: [] })).status,
    'budget',
  )
  assert.equal(requests.length, 1)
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
  console.log('AI budget checks passed.')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await clear()
  for (const [key, value] of Object.entries(saved))
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  server.closeAllConnections()
  server.close()
  await payload.destroy()
  // The SDK's HTTP client keeps connections open, so the process ends here.
  process.exit(process.exitCode || 0)
}
