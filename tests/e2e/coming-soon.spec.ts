import { expect, test, type Page } from '@playwright/test'
import { login } from '../support/auth'

// While no release is Live (before the first publish, or after unpublishing), visitors get the
// Coming soon page with 503 and Retry-After, so search engines keep what they had indexed
// (src/proxy.ts, src/app/api/coming-soon).
const state = async (page: Page) =>
  (await (await page.request.get('/api/publication')).json()) as { live: number | null }

test('while nothing is Live, visitors get Coming soon with 503', async ({ page, request }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const { live } = await state(page)
  expect(live).toBeTruthy()
  const unpublished = await page.request.post('/api/publication', {
    headers,
    data: { action: 'unpublish', expected: live },
  })
  expect(unpublished.ok(), await unpublished.text()).toBe(true)
  try {
    // Each server remembers a Live answer for up to 15 seconds.
    await expect
      .poll(async () => (await request.get('/')).status(), { timeout: 30_000, intervals: [1000] })
      .toBe(503)
    for (const path of ['/about', '/blog', '/fr']) {
      const response = await request.get(path)
      expect(response.status(), path).toBe(503)
      expect(response.headers()['retry-after']).toBe('3600')
      expect(await response.text()).toContain('Coming soon')
    }
    // Signed-in people still reach the admin.
    expect((await page.request.get('/admin')).ok()).toBe(true)
  } finally {
    const restored = await page.request.post('/api/publication', {
      headers,
      data: { action: 'restore', expected: null, release: live },
    })
    expect(restored.ok(), await restored.text()).toBe(true)
  }
  // Publishing shows the site at once: a server that saw nothing Live asks again every time.
  expect((await request.get('/')).status()).toBe(200)
})
