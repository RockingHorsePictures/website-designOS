import { test, expect } from '@playwright/test'
import { login } from '../support/auth'

// The page check scores a page and takes you to each fix; Site health lists every page's score.
test('page score, go to field, and the site-wide view @mobile', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: 'Score check',
      slug: 'score-check-e2e',
      summary: 'A page used by the page score browser test, long enough to describe it.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Text',
            props: {
              id: 'score-text',
              heading: 'Why us',
              body: 'We are the leading firm for this.',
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
    await page.goto(`/admin/collections/pages/${id}`)
    await page.getByText('Search & quality', { exact: true }).click()
    await page.getByRole('button', { name: 'Check this page' }).click()
    const card = page.getByLabel('Page score')
    await expect(card).toBeVisible()
    await expect(card).toContainText('Overall')
    await expect(card).toContainText('Trust')
    const claim = page.locator('.dos-quality li', { hasText: 'comparative claims' })
    await expect(claim).toContainText('Trust')
    // The evidence field is on another tab: the button opens it and brings the field into view.
    await claim.getByRole('button', { name: 'Go to field' }).click()
    await expect(page.locator('#field-evidence')).toBeInViewport()

    await page.goto('/admin')
    await page.getByRole('button', { name: 'Check the whole site' }).click()
    await page.getByText('Pages by score', { exact: false }).click()
    const row = page.locator('.dos-page-scores tr', { hasText: 'Page: Score check' })
    await expect(row.getByRole('link', { name: 'Page: Score check' })).toHaveAttribute(
      'href',
      `/admin/collections/pages/${id}`,
    )
    const finding = page.locator('.dos-site-health li', { hasText: 'comparative claims' }).filter({
      hasText: 'Page: Score check',
    })
    await finding.getByRole('link', { name: 'Go to field' }).click()
    await expect(page).toHaveURL(new RegExp(`/admin/collections/pages/${id}\\?fix=evidence`))
    await expect(page.locator('#field-evidence')).toBeInViewport()
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
