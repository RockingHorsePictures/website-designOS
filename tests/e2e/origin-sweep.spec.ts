import { expect, test } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { login } from '../support/auth'

// Cross-site requests (docs/ROADMAP_1.0.md, Phase 10): a page elsewhere must not act with a
// signed-in person's cookie. Every route that changes something refuses a foreign Origin, apart
// from these, which never act on a cookie from another site.
const noOriginCheck: Record<string, string> = {
  'src/app/(payload)/api/[...slug]/route.ts':
    'Payload’s REST API: a cookie counts only from the origins in payload.config.ts `csrf`.',
  'src/app/api/ai/connect/route.ts':
    'No session: a pairing code the owner types, then a one-time secret (rate limited).',
  'src/app/api/ai/request/route.ts':
    'Only the live AI connection’s key; a cookie from another site is ignored (`csrf`).',
}
const mutating = /export (?:async )?(?:function|const) (POST|PUT|PATCH|DELETE)\b/g
const originCheck = /get\('origin'\)|sameOrigin\(/

// Payload's own REST handlers re-exported where a route shadows Payload's (`= toPayload(REST_…`).
const payloadHandler = (source: string, method: string) =>
  new RegExp(`export const ${method} = toPayload\\(REST_`).test(source)

type Route = {
  file: string
  url: string | null
  methods: string[]
  payloadMethods: string[]
  checked: boolean
}
function routes(dir = 'src/app'): Route[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const here = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) return routes(here)
    if (entry.name !== 'route.ts') return []
    const source = readFileSync(here, 'utf8')
    const found = [...source.matchAll(mutating)].map((m) => m[1])
    if (!found.length) return []
    const methods = found.filter((m) => !payloadHandler(source, m))
    const payloadMethods = found.filter((m) => payloadHandler(source, m))
    const segments = path.posix
      .dirname(here)
      .split('/')
      .slice(2)
      .filter((s) => !/^\(.*\)$/.test(s))
    const url = segments.some((s) => s.startsWith('[...'))
      ? null
      : '/' +
        segments
          .map((s, i) => (/^\[.+\]$/.test(s) ? (segments[i - 1] === 'forms' ? 'contact' : '1') : s))
          .join('/')
    return [{ file: here, url, methods, payloadMethods, checked: originCheck.test(source) }]
  })
}
const all = routes()

test('every route that changes something checks where the request came from', () => {
  expect(all.length).toBeGreaterThan(20)
  for (const route of all)
    expect(
      route.checked || route.file in noOriginCheck,
      `${route.file} (${route.methods.join(', ')}) neither checks Origin nor is listed with a reason`,
    ).toBe(true)
  for (const file of Object.keys(noOriginCheck))
    expect(
      all.some((route) => route.file === file),
      `${file} is listed but no longer exists`,
    ).toBe(true)
})

test('a request from another site is refused, even with a signed-in cookie', async ({ page }) => {
  test.setTimeout(120_000)
  await login(page)
  const foreign = { Origin: 'https://attacker.example', 'Content-Type': 'application/json' }
  for (const route of all.filter((r) => r.checked && r.url))
    for (const method of route.methods) {
      const res = await page.request.fetch(route.url!, { method, headers: foreign, data: '{}' })
      // 403: the route refused the origin. 401: Payload ignored the cookie, so nobody is signed in.
      expect([401, 403, 405], `${method} ${route.url} from another site`).toContain(res.status())
    }
  // Payload's handlers where a route shadows Payload's: they ignore the cookie like the REST API.
  for (const route of all.filter((r) => r.payloadMethods.length && r.url))
    for (const method of route.payloadMethods) {
      const url = route.url!.replace(/\/[^/]+$/, '/1')
      const res = await page.request.fetch(url, { method, headers: foreign, data: '{}' })
      expect([401, 403, 404], `${method} ${url} from another site`).toContain(res.status())
    }

  // The AI connection's route does not accept a person's cookie from another site either.
  const ai = await page.request.post('/api/ai/request', { headers: foreign, data: '{}' })
  expect(ai.status()).toBe(401)

  // Payload's REST API ignores the cookie from another site, so nothing changes.
  const origin = new URL(page.url()).origin
  const own = { Origin: origin }
  const { docs } = (await (
    await page.request.get('/api/pages?limit=1&depth=0', { headers: own })
  ).json()) as {
    docs: { id: number; updatedAt: string; title: string }[]
  }
  const target = docs[0]
  const me = (
    (await (await page.request.get('/api/users/me', { headers: own })).json()) as {
      user: { id: number; name: string }
    }
  ).user
  const attempts = [
    page.request.post('/api/pages', {
      headers: foreign,
      data: { title: 'Cross-site', slug: 'cross-site' },
    }),
    page.request.patch(`/api/pages/${target.id}`, {
      headers: foreign,
      data: { title: 'Cross-site' },
    }),
    page.request.delete(`/api/pages/${target.id}`, { headers: foreign }),
    page.request.post('/api/globals/site-settings', {
      headers: foreign,
      data: { siteName: 'Cross-site' },
    }),
    page.request.patch(`/api/users/${me.id}`, { headers: foreign, data: { name: 'Cross-site' } }),
  ]
  for (const res of await Promise.all(attempts))
    expect([401, 403, 404], `${res.url()} from another site`).toContain(res.status())
  const after = (await (
    await page.request.get(`/api/pages/${target.id}?depth=0`, { headers: own })
  ).json()) as {
    updatedAt: string
    title: string
  }
  expect([after.title, after.updatedAt]).toEqual([target.title, target.updatedAt])
  const meAfter = (await (await page.request.get('/api/users/me', { headers: own })).json()) as {
    user: { name: string }
  }
  expect(meAfter.user.name).toBe(me.name)
  expect(
    (
      await page.request
        .get('/api/pages?where[slug][equals]=cross-site', { headers: own })
        .then((r) => r.json())
    ).totalDocs,
  ).toBe(0)
})
