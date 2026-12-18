import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Lists in the admin name their rows after their content (src/cms/row-labels.ts).
test('list rows show their own labels', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const navigation = await (await page.request.get('/api/globals/navigation?depth=0')).json()
  const footer = navigation.footer ?? []
  const stamp = Date.now()
  const set = async (rows: unknown[]) =>
    expect(
      (
        await page.request.post('/api/globals/navigation', {
          headers,
          data: { footer: rows },
        })
      ).ok(),
    ).toBe(true)
  await set([
    { label: `Privacy ${stamp}`, url: '/privacy' },
    { label: `Contact us ${stamp}`, url: '/contact' },
  ])
  try {
    await page.goto('/admin/globals/navigation')
    await expect(
      page.locator('#field-footer').getByText(`Privacy ${stamp}`, { exact: true }),
    ).toBeVisible()
    await expect(
      page.locator('#field-footer').getByText(`Contact us ${stamp}`, { exact: true }),
    ).toBeVisible()
    await expect(page.locator('#field-footer').getByText(/^Row \d+$/)).toHaveCount(0)

    // A form's fields are named after their labels.
    const forms = await (await page.request.get('/api/forms?limit=1&depth=0')).json()
    const form = forms.docs[0]
    test.skip(!form?.fields?.length, 'No form in the seed')
    await page.goto(`/admin/collections/forms/${form.id}`)
    await expect(
      page.locator('#field-fields').getByText(form.fields[0].label, { exact: true }).first(),
    ).toBeVisible()
  } finally {
    await set(footer)
  }
})
