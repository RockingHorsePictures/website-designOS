import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Search on Overview (src/editor/SearchPerformance.tsx) before Search Console and Bing are
// connected: it says so and how to connect, and the data route never exposes keys. Fetching,
// gaps and "Add to Search Strategy" are in npm run test:search. Desktop only.
test('Search says how to connect Search Console and Bing', async ({ page }) => {
  await login(page)
  const data = await (await page.request.get('/api/search-data')).json()
  expect(data).toMatchObject({ google: null, bing: null, problems: [], canAdd: true })
  expect(JSON.stringify(data)).not.toMatch(/private_key|apikey/i)

  await page.goto('/admin')
  const panel = page.getByRole('region', { name: 'Search', exact: true })
  await panel.scrollIntoViewIfNeeded()
  await expect(panel).toContainText('Google Search Console: not connected')
  await expect(panel).toContainText('Bing Webmaster Tools: not connected')
  await panel.getByText('How to connect').click()
  await expect(panel.getByText('GOOGLE_SEARCH_CONSOLE_CREDENTIALS')).toBeVisible()
  await expect(panel.getByText('BING_WEBMASTER_API_KEY')).toBeVisible()

  // Adding to the strategy is for people who can edit, from this site only.
  const refused = await page.request.post('/api/search-data/strategy', {
    headers: { Origin: 'https://elsewhere.example' },
    data: { kind: 'question', text: 'x' },
  })
  expect(refused.status()).toBe(403)
  const invalid = await page.request.post('/api/search-data/strategy', {
    headers: { Origin: new URL(page.url()).origin },
    data: { kind: 'other', text: 'x' },
  })
  expect(invalid.status()).toBe(400)
})
