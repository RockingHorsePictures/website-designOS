import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Live pages are rendered once and served from the cache (at the CDN on Vercel) until the next
// publish, which renders them again from the new release (src/app/(site), src/lib/releases.ts).
test('Live pages are cached, and publishing refreshes them', async ({ page, request }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const slug = `cached-${Date.now()}`
  const visit = async () => {
    const response = await request.get(`/${slug}`)
    return { status: response.status(), cache: response.headers()['x-nextjs-cache'] }
  }
  const created = await page.request.post('/api/pages', {
    headers,
    data: { title: `Cached ${slug}`, slug, summary: 'Live caching check.' },
  })
  const id: number = (await created.json()).doc.id
  try {
    // Not published yet: the "not found" page is cached like any other.
    expect((await visit()).status).toBe(404)
    expect(await visit()).toEqual({ status: 404, cache: 'HIT' })
    await publishWorkspace(page)
    expect((await visit()).status).toBe(200)
    expect(await visit()).toEqual({ status: 200, cache: 'HIT' })
    // Requests that depend on the visitor are never cached.
    for (const path of ['/search?q=cached', '/blog?page=2', '/preview'])
      expect(
        (await request.get(path, { maxRedirects: 0 })).headers()['x-nextjs-cache'],
        path,
      ).toBeUndefined()
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
  expect((await visit()).status).toBe(404)
})
