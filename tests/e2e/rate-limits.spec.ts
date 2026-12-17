import { type APIRequestContext } from '@playwright/test'
import { expect, test } from '../support/test'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { login } from '../support/auth'

// Rate limits (src/lib/rate-limit.ts) through the real routes. Each case makes one request so the
// route creates its own count (keys are salted hashes of the address), raises that count to the
// limit in the database, and checks that the next request is refused and changes nothing.
// Password sign-in throttles are covered in scripts/test-security.ts; Google sign-in is not set up
// in tests, and /setup only runs on a site with no accounts.
const touched = new Set<string>()
async function sql<T>(text: string, values: unknown[] = []) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    return (await db.query(text, values)).rows as T[]
  } finally {
    await db.end()
  }
}
// Fill the newest window of a bucket (the one the route just counted in) up to `count`.
async function fill(bucket: string, count: number) {
  touched.add(bucket)
  const rows = await sql<{ n: number }>(
    `UPDATE designos_rate_limits SET count = $2
     WHERE bucket = $1 AND window_start = (SELECT max(window_start) FROM designos_rate_limits WHERE bucket = $1)
     RETURNING count AS n`,
    [bucket, count],
  )
  expect(rows.length, `the route counted in ${bucket}`).toBeGreaterThan(0)
}
const clear = (buckets: string[]) =>
  sql(`DELETE FROM designos_rate_limits WHERE bucket = ANY($1)`, [buckets])
test.afterEach(async () => {
  await clear([...touched])
  touched.clear()
})

test('enquiries: five per sender and sixty a minute site-wide', async ({ page }) => {
  await login(page)
  await clear(['form-sender', 'form-site'])
  const email = `limit-${Date.now()}@example.test`
  const send = () =>
    page.request.post('/api/forms/contact', {
      headers: { Accept: 'application/json' },
      data: { name: 'Limit check', email, message: 'Counting enquiries.', page: '/' },
    })
  const stored = async () =>
    (await (await page.request.get(`/api/form-submissions?where[email][equals]=${email}`)).json())
      .totalDocs as number
  expect((await send()).status()).toBe(200)
  await fill('form-sender', 5)
  const refused = await send()
  expect(refused.status()).toBe(429)
  expect((await refused.json()).error).toBeTruthy()
  await clear(['form-sender'])
  expect((await send()).status()).toBe(200)
  await fill('form-site', 60)
  expect((await send()).status()).toBe(429)
  expect(await stored()).toBe(2)
})

test('page passwords: ten tries per visitor, a hundred per page, counted atomically', async ({
  request,
}) => {
  await clear(['page-access', 'page-access-page'])
  const attempt = (id: string, r: APIRequestContext = request) =>
    r.post('/api/page-access', {
      form: { id, password: 'wrong', back: '/' },
      maxRedirects: 0,
    })
  // 25 at once against a limit of 10: exactly 10 get an answer.
  const page = String(900000 + Math.floor(Math.random() * 1000))
  const answers = await Promise.all(Array.from({ length: 25 }, () => attempt(page)))
  touched.add('page-access').add('page-access-page')
  expect(answers.filter((a) => a.status() !== 429).length).toBe(10)
  await clear(['page-access'])
  expect((await attempt(page)).status()).not.toBe(429)
  await fill('page-access-page', 100)
  expect((await attempt(page)).status()).toBe(429)
})

test('AI connection requests: ten starts an hour, 240 checks per 15 minutes', async ({
  request,
}) => {
  await clear(['ai-connect-start', 'ai-connect-collect'])
  const start = () =>
    request.post('/api/ai/connect', { data: { step: 'start', label: 'Limit check' } })
  expect((await start()).status()).toBe(200)
  await fill('ai-connect-start', 10)
  expect((await start()).status()).toBe(429)
  const collect = () =>
    request.post('/api/ai/connect', {
      data: { step: 'collect', code: 'ABCD-EFGH', secret: randomBytes(16).toString('hex') },
    })
  expect((await collect()).status()).not.toBe(429)
  await fill('ai-connect-collect', 240)
  expect((await collect()).status()).toBe(429)
})

test('measurement beacons: 120 a minute per visitor', async ({ page }) => {
  await clear(['measure'])
  await page.goto('/')
  const origin = new URL(page.url()).origin
  const beacon = () =>
    page.request.post('/api/measure', {
      headers: { Origin: origin, 'Content-Type': 'text/plain' },
      data: JSON.stringify({ path: '/', landing: true }),
    })
  expect((await beacon()).status()).toBe(204)
  await fill('measure', 120)
  expect((await beacon()).status()).toBe(429)
})

test('two-step codes: limited per person and per address', async ({ page, browser, undo }) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const email = `codes-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Code limit', role: 'editor' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = await made.json()
  const person = await browser.newContext({ baseURL: base })
  undo(async () => {
    await person.close()
    await page.request.delete(`/api/users/${doc.id}`, { headers })
  })
  const signIn = await person.request.post('/api/users/login', { data: { email, password } })
  expect(signIn.ok(), await signIn.text()).toBe(true)
  const code = () => person.request.post('/api/users/two-factor', { data: { code: '000000' } })
  expect((await code()).status()).not.toBe(429)
  await fill('two-factor', 1000)
  expect((await code()).status()).toBe(429)
  await clear(['two-factor'])
  expect((await code()).status()).not.toBe(429)
  await fill('two-factor-ip', 1000)
  expect((await code()).status()).toBe(429)
})
