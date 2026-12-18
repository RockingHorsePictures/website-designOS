import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Optimise on Overview (src/editor/Optimise.tsx) on a site without AI: it says it needs the AI,
// and its route refuses to start and checks where requests come from. Planning, fixing in one
// named batch, pausing and stopping are in npm run test:optimise. Desktop only.
test('Optimise explains it needs the AI, and Changes by AI filters a batch', async ({ page }) => {
  await login(page)
  const overview = await (await page.request.get('/api/optimise')).json()
  expect(overview).toMatchObject({ enabled: false, batchFixes: 25, run: null })
  expect(Object.keys(overview.plan).sort()).toEqual(['alt', 'description', 'faq', 'links', 'title'])

  await page.goto('/admin')
  const panel = page.getByRole('region', { name: 'Optimise', exact: true })
  await panel.scrollIntoViewIfNeeded()
  await expect(panel).toContainText('Optimise needs the site’s AI, which is off.')
  await expect(panel.getByRole('button', { name: /Fix up to/ })).toHaveCount(0)

  const origin = new URL(page.url()).origin
  const refused = await page.request.post('/api/optimise', {
    headers: { Origin: 'https://elsewhere.example' },
    data: { action: 'start', scope: 'batch' },
  })
  expect(refused.status()).toBe(403)
  const off = await page.request.post('/api/optimise', {
    headers: { Origin: origin },
    data: { action: 'start', scope: 'batch' },
  })
  expect(off.status()).toBe(503)
  const unknown = await page.request.post('/api/optimise', {
    headers: { Origin: origin },
    data: { action: 'step', id: '../etc' },
  })
  expect(unknown.status()).toBe(400)

  await page.goto('/admin/ai-changes?batch=optimise-20261217-00000000')
  await expect(page.getByText('Nothing in this batch.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'See every change by AI' })).toBeVisible()
})
