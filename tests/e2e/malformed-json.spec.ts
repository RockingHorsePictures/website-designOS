import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// A request whose body is not JSON is the sender's mistake: the editor's API routes answer 400
// and do not record it as a server error (src/lib/error-log.ts).
test('editor API routes answer malformed JSON with 400, not a server error', async ({ page }) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin, 'Content-Type': 'application/json' }
  const errors = async () =>
    ((await (await page.request.get('/api/errors')).json()) as { errors: number }).errors
  const before = await errors()
  const pages = (await (await page.request.get('/api/pages?limit=1&depth=0')).json()) as {
    docs: { id: number }[]
  }
  const id = pages.docs[0].id
  for (const route of [
    '/api/quality',
    '/api/publication',
    `/api/protection?collection=pages&id=${id}`,
  ]) {
    for (const data of ['{not json', 'null', '"text"']) {
      // Raw bytes: Playwright would JSON-encode a string that isn't JSON.
      const res = await page.request.post(route, { headers, data: Buffer.from(data) })
      expect(res.status(), `${route} with ${data}`).toBe(400)
    }
  }
  // Errors are recorded after the response; give any a moment to land.
  await page.waitForTimeout(1000)
  expect(await errors()).toBe(before)
})
