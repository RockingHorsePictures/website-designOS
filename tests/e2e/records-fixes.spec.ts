import { expect, test } from '@playwright/test'
import { enterCode, login, seedEmail, seedSecret } from '../support/auth'

// Screens that sent people to the wrong place, Overview's loading state when its data cannot
// load, and fields owners should not see.
test('signing in from the composer returns to the composer', async ({ page, browser }) => {
  await login(page)
  const home = await (await page.request.get('/api/pages?where[slug][equals]=home&depth=0')).json()
  const id = home.docs[0].id as number
  const context = await browser.newContext()
  const guest = await context.newPage()
  await guest.goto(`/editor/${id}`)
  await expect(guest).toHaveURL(new RegExp(`/admin/login\\?redirect=%2Feditor%2F${id}$`))
  await guest.getByRole('textbox', { name: 'Email *', exact: true }).fill(seedEmail())
  await guest
    .getByLabel('Password', { exact: true })
    .fill(process.env.SEED_PASSWORD || 'ci-only-example-password-not-for-production')
  await guest.getByRole('button', { name: 'Login', exact: true }).click()
  await guest.waitForURL(/\/two-factor/)
  await enterCode(guest, seedSecret())
  await expect(guest).toHaveURL(new RegExp(`/editor/${id}$`))
  await context.close()
})

test('Overview says when it cannot load, and Try again recovers @mobile', async ({ page }) => {
  await login(page)
  await page.route('**/api/dashboard', (route) => route.fulfill({ status: 500, body: '{}' }))
  await page.goto('/admin')
  const problem = page.getByRole('alert').filter({ hasText: 'Overview could not load' })
  await expect(problem).toBeVisible()
  await page.unroute('**/api/dashboard')
  await problem.getByRole('button', { name: 'Try again' }).click()
  await expect(problem).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Quick actions' })).toBeVisible()
  // Checklist links go to the guide, not to an unrelated screen.
  const email = page.getByRole('link', { name: /Connect email/ })
  if (await email.count()) await expect(email).toHaveAttribute('href', /DEPLOY\.md#5-email$/)
  const google = page.getByRole('link', { name: /Turn on Sign in with Google/ })
  if (await google.count())
    await expect(google).toHaveAttribute('href', /DEPLOY\.md#4-optional-sign-in-with-google$/)
})

test('owners do not see the demo flag or AI-only account fields', async ({ page }) => {
  await login(page)
  await page.goto('/admin/collections/pages/create')
  await expect(page.getByLabel('Title').first()).toBeVisible()
  await expect(page.getByText('Demo', { exact: true })).toHaveCount(0)
  const me = await (await page.request.get('/api/users/me')).json()
  await page.goto(`/admin/collections/users/${me.user.id}`)
  await expect(page.getByLabel('Name')).toBeVisible()
  await expect(page.getByText('Read-only AI connection')).toHaveCount(0)
})
