import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { apiSignIn, enterCode, login, passwordSignIn } from '../support/auth'

// The account screen's signed-in sessions: a person signs out their other devices, and an
// administrator signs someone out everywhere.
test('people sign out other devices, and administrators sign anyone out', async ({
  page,
  browser,
}) => {
  await login(page)
  const base = new URL(page.url()).origin
  const email = `sessions-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const created = await page.request.post('/api/users', {
    headers: { Origin: base },
    data: { email, password, name: 'Sessions editor', role: 'editor' },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id = (await created.json()).doc.id

  const other = await browser.newContext({ baseURL: base, userAgent: 'deploy-script/1.0' })
  const laptop = await browser.newContext({ baseURL: base })
  try {
    // Signed in twice: by a script, then in a browser.
    const { secret } = await apiSignIn(other.request, email, password)
    const signedIn = async () => (await (await other.request.get('/api/users/me')).json()).user
    expect(await signedIn()).toBeTruthy()
    const mine = await laptop.newPage()
    await passwordSignIn(mine, email, password)
    await enterCode(mine, secret)

    await mine.goto('/admin/account')
    const sessions = mine.getByTestId('session')
    await expect(sessions).toHaveCount(2)
    await expect(sessions.filter({ hasText: 'this device' })).toHaveCount(1)
    await expect(sessions.filter({ hasText: 'A script or app' })).toHaveCount(1)
    await expect(sessions.first()).toContainText('Signed in with a password on')

    // Sign out everywhere else: the script's session stops working at once; this one stays.
    await mine.getByRole('button', { name: 'Sign out everywhere else' }).click()
    await expect(sessions).toHaveCount(1)
    await expect(sessions.first()).toContainText('this device')
    expect(await signedIn()).toBeFalsy()
    await mine.reload()
    await expect(mine.getByTestId('session')).toHaveCount(1)

    // An administrator sees the same list on the person's account, and signs them out.
    await page.goto(`/admin/collections/users/${id}`)
    await expect(page.getByTestId('session')).toHaveCount(1)
    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Sign this person out everywhere' }).click()
    await expect(page.getByText('Not signed in anywhere.')).toBeVisible()
    await mine.goto('/admin')
    await expect(mine).toHaveURL(/\/admin\/login/)

    // Both are in the audit log.
    const log = await page.request.get(
      `/api/audit-log?where[targetId][equals]=${id}&sort=createdAt&limit=20&depth=0`,
    )
    const summaries = ((await log.json()).docs as { summary: string }[]).map((e) => e.summary)
    expect(summaries).toContain('Signed out everywhere except this device (1 session)')
    expect(summaries).toContain(`Signed ${email} out everywhere (1 session)`)
  } finally {
    await other.close()
    await laptop.close()
    await page.request.delete(`/api/users/${id}`, { headers: { Origin: base } })
  }
})
