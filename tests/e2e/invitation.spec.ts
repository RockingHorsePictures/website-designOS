import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Inviting a teammate (src/lib/invitation.ts). The test server has no email, so the dialog shows
// the set-password link; it opens the set-password page, and the new person then sets up their
// two-step code.
test('an administrator invites a teammate who sets their password from the link @mobile', async ({
  page,
  browser,
}) => {
  await login(page)
  const email = `invited-${Date.now()}@example.test`
  await page.goto('/admin')
  await page.getByRole('button', { name: /Invite a teammate/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Invite a teammate' })
  await dialog.getByLabel('Name').fill('Grace Hopper')
  await dialog.getByLabel('Email').fill(email)
  await dialog.getByRole('button', { name: 'Send invitation' }).click()
  await expect(dialog.getByRole('status').first()).toContainText(
    'send Grace Hopper this link yourself',
  )
  const link = await dialog.getByLabel('Set-password link').inputValue()
  expect(link).toMatch(/\/admin\/reset\/[0-9a-f]+$/)
  const users = await (
    await page.request.get(`/api/users?where[email][equals]=${encodeURIComponent(email)}&depth=0`)
  ).json()
  const id = users.docs[0].id as number
  try {
    // The new person, signed out, sets a password from the link.
    const context = await browser.newContext()
    const guest = await context.newPage()
    await guest.goto(link)
    const password = `Invited-${randomBytes(12).toString('base64url')}-ok`
    await guest.getByLabel('New Password').fill(password)
    await guest.getByLabel('Confirm Password').fill(password)
    await guest.getByRole('button', { name: /Reset Password/i }).click()
    // Sessions count only after a real sign-in (src/lib/auth/sessions.ts), so they sign in with it
    // and go on to set up their two-step code.
    await expect(guest).toHaveURL(/\/admin\/login/, { timeout: 20_000 })
    await guest.getByLabel('Email').fill(email)
    await guest.getByLabel('Password').fill(password)
    await guest.getByRole('button', { name: 'Login' }).click()
    await expect(guest).toHaveURL(/\/two-factor/, { timeout: 20_000 })
    // The link works once.
    const again = await context.request.post('/api/users/reset-password', {
      headers: { Origin: new URL(link).origin },
      data: { token: link.split('/').pop(), password: `${password}-again` },
    })
    expect(again.ok()).toBe(false)
    await context.close()
  } finally {
    await page.request.delete(`/api/users/${id}`, {
      headers: { Origin: new URL(page.url()).origin },
    })
  }
})
