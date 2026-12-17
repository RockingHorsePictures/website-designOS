import { test, expect } from '@playwright/test'
import { login } from '../support/auth'

// Without an AI provider, the suggestions panel says so and hand editing is untouched; the
// field Suggest buttons stay hidden. (The AI path itself runs in npm run test:ai-suggest.)
test('AI suggestions are off without a provider @mobile', async ({ page }) => {
  await login(page)
  const status = await (await page.request.get('/api/ai-suggest')).json()
  test.skip(status.enabled, 'This run has an AI provider configured.')
  expect(status.allowed).toBe(true)
  const services = await (await page.request.get('/api/services?limit=1&depth=0&sort=id')).json()
  await page.goto(`/admin/collections/services/${services.docs[0].id}`)
  await page.getByText('Search & quality', { exact: true }).click()
  const panel = page.locator('.dos-suggestions')
  await expect(panel.getByRole('heading', { name: 'AI suggestions' })).toBeVisible()
  await expect(panel).toContainText('AI suggestions are off on this site.')
  await expect(panel.getByRole('button', { name: 'FAQs' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Suggest a title' })).toHaveCount(0)
  // Asking anyway is refused politely, not with a server error.
  const asked = await page.request.post('/api/ai-suggest', {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      action: 'suggest',
      collection: 'services',
      id: services.docs[0].id,
      kind: 'faq',
      locale: 'en',
    },
  })
  expect(asked.status()).toBe(503)
})
