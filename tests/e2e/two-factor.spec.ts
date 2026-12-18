import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { currentStep, totp } from '../../src/lib/auth/totp'
import { apiSignIn, freshCode, login, passwordSignIn } from '../support/auth'

// Two-step sign-in (src/lib/auth/two-factor.ts) for a new person: setting it up, signing in with a
// code or a recovery code, each code counting once, and an administrator's reset.

const watchPolicy = (page: Page) => {
  const violations: string[] = []
  page.on('console', (m) => {
    if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text())
  })
  return violations
}

test('a password alone never signs a person in; the authenticator code does', async ({
  page,
  browser,
}) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const email = `two-step-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Two-step person', role: 'editor' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = await made.json()
  const first = await browser.newContext({ baseURL: base })
  const second = await browser.newContext({ baseURL: base })
  try {
    // The first sign-in sets it up.
    const person = await first.newPage()
    const violations = watchPolicy(person)
    await passwordSignIn(person, email, password)
    await expect(person.getByRole('heading', { name: 'Set up two-step sign-in' })).toBeVisible()
    await expect(person.getByRole('img', { name: /QR code/ })).toBeVisible()
    // Until then the session counts for nothing, and every staff page leads back here.
    expect((await (await person.request.get('/api/users/me')).json()).user).toBeNull()
    expect((await person.request.get('/api/pages?limit=1')).status()).toBe(403)
    await person.goto('/admin/collections/pages')
    await expect(person).toHaveURL(/\/two-factor\?next=%2Fadmin%2Fcollections%2Fpages$/)
    const secret = (await person.getByTestId('totp-secret').getAttribute('data-secret'))!
    await person.getByLabel('Code from your authenticator app').fill('000000')
    await person.getByRole('button', { name: 'Turn on two-step sign-in' }).click()
    await expect(person.locator('.setup-error')).toContainText('not right')
    const code = await freshCode(secret)
    await person.getByLabel('Code from your authenticator app').fill(code)
    await person.getByRole('button', { name: 'Turn on two-step sign-in' }).click()
    const recovery = (await person.getByTestId('recovery-codes').textContent())!.split('\n')
    expect(recovery).toHaveLength(10)
    await person.getByRole('button', { name: /continue/ }).click()
    await expect(person).toHaveURL(/\/admin\/collections\/pages$/)
    expect((await (await person.request.get('/api/users/me')).json()).user.email).toBe(email)
    expect(violations).toEqual([])
    // The secret and recovery codes are never readable, even by the account itself.
    const own = await (await person.request.get(`/api/users/${doc.id}`)).json()
    for (const field of ['totpSecret', 'totpPending', 'totpRecoveryCodes', 'totpLastStep'])
      expect(own[field]).toBeUndefined()
    expect(own.totpEnabledAt).toBeTruthy()

    // A second sign-in: the code already used is refused; a recovery code works, once.
    const again = await second.newPage()
    await passwordSignIn(again, email, password)
    await expect(again.getByRole('heading', { name: 'Two-step sign-in' })).toBeVisible()
    const reused = await again.request.post('/api/users/two-factor', { data: { code } })
    expect(reused.status()).toBe(400)
    await again.getByRole('button', { name: /recovery code/ }).click()
    await again.getByLabel('Recovery code').fill(recovery[0].toUpperCase())
    await again.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(again).toHaveURL(/\/admin$/)
    const third = await browser.newContext({ baseURL: base })
    try {
      const signIn = await third.request.post('/api/users/login', { data: { email, password } })
      expect(signIn.ok()).toBe(true)
      const used = await third.request.post('/api/users/two-factor', {
        data: { recoveryCode: recovery[0] },
      })
      expect(used.status()).toBe(400)
      // A code from an older step than the last accepted one never counts either.
      const old = await third.request.post('/api/users/two-factor', {
        data: { code: totp(secret, currentStep() - 1) },
      })
      expect(old.status()).toBe(400)
    } finally {
      await third.close()
    }

    // Only administrators reset someone's two-step sign-in.
    const me = await (await again.request.get('/api/users/me')).json()
    const refused = await again.request.post(`/api/users/${me.user.id}/two-factor-reset`)
    expect(refused.status()).toBe(403)
    // The administrator resets it from the person's account screen.
    await page.goto(`/admin/collections/users/${doc.id}`)
    await expect(page.getByText(/^Set up on /)).toBeVisible()
    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Reset two-step sign-in' }).click()
    await expect(page.getByText(/^Not set up yet/)).toBeVisible()
    // Their sessions end, and the next sign-in sets it up again.
    expect((await (await again.request.get('/api/users/me')).json()).user).toBeNull()
    const fresh = await browser.newContext({ baseURL: base })
    try {
      const { secret: renewed } = await apiSignIn(fresh.request, email, password)
      expect(renewed).not.toBe(secret)
    } finally {
      await fresh.close()
    }
  } finally {
    await first.close()
    await second.close()
    await page.request.delete(`/api/users/${doc.id}`, { headers })
  }
})

test('signing out before the second step ends the session', async ({ browser, page }) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const email = `two-step-out-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Leaves early', role: 'editor' },
  })
  const { doc } = await made.json()
  const context = await browser.newContext({ baseURL: base })
  try {
    const person = await context.newPage()
    await passwordSignIn(person, email, password)
    const token = (await context.cookies()).find((c) => c.name === 'payload-token')!.value
    await person.getByRole('button', { name: 'Sign out' }).click()
    await expect(person).toHaveURL(/\/admin\/login/)
    // The session is gone from the server, not just the browser.
    const stale = await browser.newContext({ baseURL: base })
    try {
      await stale.addCookies([{ name: 'payload-token', value: token, url: base }])
      const status = await (await stale.request.get('/api/users/two-factor')).json()
      expect(status.signedIn).toBe(false)
    } finally {
      await stale.close()
    }
  } finally {
    await context.close()
    await page.request.delete(`/api/users/${doc.id}`, { headers })
  }
})
