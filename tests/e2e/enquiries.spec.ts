import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { resetFormLimits } from '../support/helpers'

// A visitor asks for their data to be deleted: staff find and delete their enquiries from the
// enquiries list.
test("staff delete a person's enquiries on request", async ({ page }) => {
  await login(page)
  await resetFormLimits()
  const email = `erase-${Date.now()}@example.test`
  const sent = await page.request.post('/api/forms/contact', {
    headers: { Accept: 'application/json' },
    data: { name: 'Erase me', email, message: 'Please forget me later.', page: '/' },
  })
  expect(sent.ok(), await sent.text()).toBe(true)
  const stored = async () =>
    (await (await page.request.get(`/api/form-submissions?where[email][equals]=${email}`)).json())
      .totalDocs as number
  expect(await stored()).toBe(1)

  await page.goto('/admin/collections/form-submissions')
  await page.getByRole('button', { name: 'Delete a person’s enquiries' }).click()
  const panel = page.getByRole('form', { name: "Delete a person's enquiries" })
  const address = panel.getByLabel('Their email address')

  // Nothing found for an address nobody used.
  await address.fill(`nobody-${Date.now()}@example.test`)
  await panel.getByRole('button', { name: 'Find their enquiries' }).click()
  await expect(panel.getByText('No enquiries use that address.')).toBeVisible()

  // Find first (nothing is deleted yet), then delete.
  await address.fill(email)
  await panel.getByRole('button', { name: 'Find their enquiries' }).click()
  await expect(panel.getByRole('button', { name: 'Delete 1 enquiry' })).toBeVisible()
  expect(await stored()).toBe(1)
  await panel.getByRole('button', { name: 'Delete 1 enquiry' }).click()
  await expect(panel.getByRole('alert')).toContainText('Deleted 1 enquiry')
  expect(await stored()).toBe(0)
})
