import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// The record screen's "Open … composer" link opens that record, in the language being edited: a
// reusable block used to open the page with the same ID instead.
test('a reusable block opens its own composer, in the edited language', async ({ page }) => {
  await login(page)
  const block = (
    await (
      await page.request.get('/api/blocks?where[title][equals]=Demo call to action&depth=0')
    ).json()
  ).docs[0] as { id: number }
  expect(block).toBeTruthy()

  await page.goto(`/admin/collections/blocks/${block.id}`)
  const link = page.getByRole('link', { name: 'Open block composer' })
  await expect(link).toHaveAttribute('href', `/editor/${block.id}?collection=blocks&locale=en`)
  await link.click()
  await expect(page.locator('.composer-title')).toHaveText('Demo call to action')
  await expect(page.getByRole('link', { name: /Block settings/ })).toBeVisible()

  const pageDoc = (await (await page.request.get('/api/pages?limit=1&depth=0&draft=true')).json())
    .docs[0] as { id: number; title: string }
  await page.goto(`/admin/collections/pages/${pageDoc.id}`)
  const pageLink = page.getByRole('link', { name: 'Open page composer' })
  await expect(pageLink).toHaveAttribute('href', `/editor/${pageDoc.id}?locale=en`)
})
