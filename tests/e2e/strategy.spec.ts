import { test, expect } from '@playwright/test'
import { login } from '../support/auth'

// The page check and Site health use Search Strategy and each page's own search fields.
test('page check and Site health report strategy findings', async ({ page }) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin }
  const profile = await (await page.request.get('/api/globals/search-profile?depth=0')).json()
  const original = {
    customerQuestions: profile.customerQuestions ?? '',
    prohibitedClaims: profile.prohibitedClaims ?? '',
    approvedTerminology: profile.approvedTerminology ?? '',
  }
  let id: number | undefined
  try {
    const saved = await page.request.post('/api/globals/search-profile', {
      headers,
      data: {
        customerQuestions: `${original.customerQuestions}\nDo you audit zephyr turbines?`,
        prohibitedClaims: `${original.prohibitedClaims}\nunbeatable zephyr`,
        approvedTerminology: `${original.approvedTerminology}\nclients, not punters`,
      },
    })
    expect(saved.ok()).toBe(true)
    const created = await page.request.post('/api/pages', {
      headers,
      data: {
        title: 'Strategy check',
        slug: 'strategy-check-e2e',
        summary: 'A page used by the strategy check browser test, with enough words here.',
        composition: {
          root: { props: {} },
          content: [
            {
              type: 'Text',
              props: {
                id: 'strategy-text',
                heading: 'Why us',
                body: 'An unbeatable zephyr service that punters love.',
                width: 'narrow',
              },
            },
          ],
        },
        seo: {
          intent: 'book a turbine survey',
          questions: [{ question: 'How long does a turbine survey take?' }],
        },
      },
    })
    expect(created.ok()).toBe(true)
    id = (await created.json()).doc.id
    await page.goto(`/admin/collections/pages/${id}`)
    await page.getByText('Search & quality', { exact: true }).click()
    await page.getByRole('button', { name: 'Check this page' }).click()
    for (const message of [
      'Prohibited claim found: “unbeatable zephyr”.',
      'Use “clients”, not “punters”',
      'Question “How long does a turbine survey take?” is not answered on this page.',
      'This page should help visitors to “book a turbine survey”',
    ])
      await expect(page.getByText(message, { exact: false })).toBeVisible()

    await page.goto('/admin')
    await page.getByRole('button', { name: 'Check the whole site' }).click()
    // The full report's score (a daily check's score tile may also be on the page).
    await expect(page.getByText(/^\d+\/100 · /)).toBeVisible()
    await page.locator('.dos-site-health summary', { hasText: 'Suggestions' }).click()
    await expect(page.getByText('“Do you audit zephyr turbines?”', { exact: false })).toBeVisible()
    await expect(
      page.locator('.dos-site-health li', { hasText: 'Prohibited claim found' }).first(),
    ).toContainText('Strategy check')
  } finally {
    if (id) await page.request.delete(`/api/pages/${id}`, { headers })
    await page.request.post('/api/globals/search-profile', { headers, data: original })
  }
})
