import { test, expect } from '@playwright/test'
import { login } from '../support/auth'

// The daily Site health check on Overview: run it now, see the score and the alerts, and add the
// suggested redirect for a broken link in one click. (Scheduling, the crawl and the bell are in
// npm run test:health.) Desktop only: a check can run once a minute.
test('daily check: score, alerts and a one-click redirect', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const slug = `health-e2e-${Date.now()}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: 'Health e2e',
      slug,
      summary: 'A page used by the Site health browser test.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Text',
            props: {
              id: 'health-e2e-text',
              heading: 'Links',
              body: `See [the old page](/${slug}-old).`,
              width: 'narrow',
            },
          },
        ],
      },
    },
  })
  expect(created.ok()).toBe(true)
  const id = (await created.json()).doc.id
  try {
    await page.goto('/admin')
    const panel = page.locator('.dos-site-health')
    await panel.getByRole('button', { name: 'Run the daily check now' }).click()
    await expect(panel.locator('.dos-health-tile__value')).toBeVisible({ timeout: 60000 })
    await expect(panel).toContainText('Last checked')
    const alert = panel.locator('li', { hasText: `Broken link to /${slug}-old` })
    await expect(alert).toBeVisible()
    await alert.getByRole('button', { name: `Redirect to /${slug}` }).click()
    await expect(alert.getByRole('status')).toContainText('Redirect added')
    const redirects = await (
      await page.request.get(`/api/redirects?where[from][equals]=/${slug}-old&depth=0`)
    ).json()
    expect(redirects.docs[0]?.to).toBe(`/${slug}`)
    await page.request.delete(`/api/redirects/${redirects.docs[0].id}`, { headers })
    // The history table is the trend's table view.
    await panel.getByText(/^Recent checks/).click()
    await expect(panel.getByRole('region', { name: 'Recent checks' })).toBeVisible()
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
