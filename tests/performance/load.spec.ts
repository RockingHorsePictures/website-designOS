import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { resetFormLimits } from '../support/helpers'
import { npx } from './npx'

// A load smoke test (autocannon, pinned): a cached Live page, and the forms endpoint flooded by
// one sender. The page stays fast and error-free; the endpoint keeps only what its limit allows
// (5 enquiries a sender in 10 minutes, src/app/api/forms/[id]/route.ts), turns the rest away
// with 429, and never fails. The floors are low enough for a CI machine; locally a cached page
// serves about 700 requests a second.
const autocannon = 'autocannon@9.0.0'
type Result = {
  requests: { average: number; total: number }
  latency: { p99: number }
  errors: number
  timeouts: number
  non2xx: number
  statusCodeStats?: Record<string, { count: number }>
}
const run = (args: string[]) =>
  JSON.parse(npx([autocannon, '--json', '--duration', '10', ...args]).toString()) as Result

test('a cached Live page and the forms endpoint hold up under load', async ({ page }) => {
  test.setTimeout(5 * 60_000)
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin }
  const email = `load-${Date.now()}@example.test`
  const stored = async () =>
    (
      await (
        await page.request.get(
          `/api/form-submissions?where[email][equals]=${encodeURIComponent(email)}&limit=100&depth=0`,
        )
      ).json()
    ).docs as { id: number }[]
  await resetFormLimits()
  try {
    // The page is served from the cache.
    await page.request.get('/')
    expect((await page.request.get('/')).headers()['x-nextjs-cache']).toBe('HIT')
    const site = run(['--connections', '20', `${origin}/`])
    console.log(
      `Live page: ${site.requests.average} requests a second, 99% within ${site.latency.p99} ms`,
    )
    expect([site.errors, site.timeouts, site.non2xx], 'errors, timeouts, non-2xx').toEqual([
      0, 0, 0,
    ])
    expect(site.requests.average).toBeGreaterThanOrEqual(100)
    expect(site.latency.p99).toBeLessThanOrEqual(500)

    const flood = run([
      '--connections',
      '10',
      '--method',
      'POST',
      '--headers',
      'content-type=application/json',
      '--headers',
      'accept=application/json',
      '--body',
      JSON.stringify({ name: 'Load test', email, message: 'A load test message.', page: '/' }),
      `${origin}/api/forms/contact`,
    ])
    const codes = Object.fromEntries(
      Object.entries(flood.statusCodeStats ?? {}).map(([code, { count }]) => [code, count]),
    )
    console.log(
      `Forms: ${flood.requests.total} posts, ${JSON.stringify(codes)}, 99% within ${flood.latency.p99} ms`,
    )
    expect([flood.errors, flood.timeouts], 'errors, timeouts').toEqual([0, 0])
    expect(Object.keys(codes).sort()).toEqual(['200', '429'])
    expect(codes['200']).toBe(5)
    expect(flood.latency.p99).toBeLessThanOrEqual(500)
    expect(await stored()).toHaveLength(5)
    // The site still answers normally.
    expect((await page.request.get('/')).ok()).toBe(true)
  } finally {
    await resetFormLimits()
    for (const doc of await stored())
      await page.request.delete(`/api/form-submissions/${doc.id}`, { headers })
  }
})
