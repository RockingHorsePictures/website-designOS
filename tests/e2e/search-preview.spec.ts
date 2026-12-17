import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Search fields with live counts and a search-result preview (src/editor/SearchLengthField.tsx,
// SearchPreviewCard.tsx), and the labelled Search Strategy.
test('search fields count characters and preview the result as you type @mobile', async ({
  page,
}) => {
  await login(page)
  const services = await (await page.request.get('/api/services?limit=1&depth=0')).json()
  const service = services.docs[0] as { id: number; title: string; slug: string }
  await page.goto(`/admin/collections/services/${service.id}`)
  await page.getByText('Search & quality', { exact: true }).click()
  const preview = page.getByRole('region', { name: 'Search result preview' })
  await expect(preview).toContainText(`${service.title} | `)
  await expect(preview).toContainText(`services › ${service.slug}`)
  const title = page.getByLabel('Search title')
  await title.fill('Short')
  await expect(page.getByText('5 characters · short, aim for 30–60')).toBeVisible()
  await expect(preview).toContainText('Short')
  await title.fill('A search title that runs on far longer than any results page would show')
  await expect(page.getByText(/^\d+ characters · long: results cut it at about 60$/)).toBeVisible()
  await expect(preview.getByText(/…$/).first()).toBeVisible()
  await page.getByLabel('Search description').fill('x'.repeat(140))
  await expect(page.getByText('140 characters · a good length')).toBeVisible()
  // By keyboard: on phones the sticky header covers the box.
  await page.getByLabel('Hide from search engines').focus()
  await page.keyboard.press('Space')
  await expect(preview).toContainText('Hidden from search engines')
  // Nothing was saved.
  await page.goto('/admin')
})

test('Search Strategy fields are labelled and grouped', async ({ page }) => {
  await login(page)
  await page.goto('/admin/globals/search-profile')
  for (const group of [
    'Your business',
    'Your clients',
    'What the site should do',
    'Voice and claims',
  ])
    await expect(page.getByText(group, { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'What the company does' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Claims never to make' })).toBeVisible()
  await expect(page.getByText('companyDescription')).toHaveCount(0)
})
