import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { resetFormLimits } from '../support/helpers'

// The notifications bell (src/editor/Notifications.tsx, src/lib/notifications.ts): a new enquiry
// shows as new, opening the bell marks everything seen, and each item links to its record.
test('a new enquiry appears under the bell and opening it marks it seen @mobile', async ({
  page,
}) => {
  await resetFormLimits()
  await login(page)
  const origin = new URL(page.url()).origin
  // Start from nothing new.
  await page.request.post('/api/notifications', { headers: { Origin: origin } })
  const name = `Bell visitor ${Date.now()}`
  const email = `bell-${Date.now()}@example.test`
  const sent = await page.request.post('/api/forms/contact', {
    headers: { Accept: 'application/json' },
    data: { name, email, message: 'Hello', page: '/' },
  })
  expect(sent.ok(), await sent.text()).toBe(true)
  const enquiry = (
    await (await page.request.get(`/api/form-submissions?where[email][equals]=${email}`)).json()
  ).docs[0] as { id: number }
  try {
    await page.goto('/admin')
    const bell = page.getByRole('button', { name: /^Notifications, \d+ new$/ })
    await expect(bell).toBeVisible()
    await bell.click()
    const panel = page.getByRole('region', { name: 'Notifications' })
    const item = panel.getByRole('link', { name: new RegExp(`New enquiry from ${name}`) })
    await expect(item).toBeVisible()
    await expect(item).toContainText('New')
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()
    await item.click()
    await expect(page).toHaveURL(new RegExp(`/admin/collections/form-submissions/${enquiry.id}$`))
    // Seen: after a reload, nothing is new.
    await page.reload()
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()
  } finally {
    await page.request.delete(`/api/form-submissions/${enquiry.id}`, {
      headers: { Origin: origin },
    })
  }
})
