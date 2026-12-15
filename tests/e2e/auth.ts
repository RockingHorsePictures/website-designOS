import { expect, type APIRequestContext, type Cookie, type Page } from '@playwright/test'
import { currentStep, stepSeconds, totp } from '../../src/lib/auth/totp'

// Signing in for the browser tests, including the second step (src/lib/auth/two-factor.ts). The
// seeded account's authenticator secret is SEED_TOTP_SECRET (scripts/seed.ts). Each code counts
// once, so one signed-in session is reused across tests rather than signing in every time.

export const seedEmail = () => process.env.SEED_EMAIL || 'editor@example.test'
export const seedSecret = () => {
  const secret = process.env.SEED_TOTP_SECRET
  if (!secret)
    throw new Error('Set SEED_TOTP_SECRET (see .github/workflows/ci.yml) to run e2e tests.')
  return secret
}

const used = new Map<string, number>()
// A code from a step this run has not used yet for the secret, waiting for the next step if needed.
export async function freshCode(secret: string) {
  let step = currentStep()
  while (step <= (used.get(secret) ?? 0)) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    step = currentStep()
  }
  used.set(secret, step)
  return totp(secret, step)
}
export const waitForNextCode = () =>
  new Promise((resolve) => setTimeout(resolve, (stepSeconds + 1) * 1000))

export async function passwordSignIn(page: Page, email: string, password: string) {
  await page.goto('/admin/login')
  await page.getByRole('textbox', { name: 'Email *', exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Login', exact: true }).click()
  await page.waitForURL(/\/two-factor/)
}

// Enters a fresh code. A code is refused if this account used it already (for instance by a
// test run before this worker started): then the next one is used.
export async function enterCode(page: Page, secret: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByLabel('Code from your authenticator app').fill(await freshCode(secret))
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith('/api/users/two-factor') && r.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Continue', exact: true }).click(),
    ])
    if (response.ok()) {
      await page.waitForURL((url) => !url.pathname.startsWith('/two-factor'))
      return
    }
    used.set(secret, currentStep())
  }
  throw new Error('The authenticator code was refused twice.')
}

let session: Cookie[] | null = null
export async function login(page: Page) {
  if (session) {
    await page.context().addCookies(session)
    await page.goto('/admin')
    if (new URL(page.url()).pathname === '/admin') return
  }
  await passwordSignIn(page, seedEmail(), process.env.SEED_PASSWORD!)
  await enterCode(page, seedSecret())
  await expect(page).toHaveURL(/\/admin$/)
  session = await page.context().cookies()
}

// Signs in over the API, completing (or first setting up) the second step. Returns the secret.
export async function apiSignIn(
  request: APIRequestContext,
  email: string,
  password: string,
  secret?: string,
) {
  const signIn = await request.post('/api/users/login', { data: { email, password } })
  expect(signIn.ok(), await signIn.text()).toBe(true)
  const status = await (await request.get('/api/users/two-factor')).json()
  const key: string = secret || status.setup?.secret
  expect(key, 'a secret to make codes from').toBeTruthy()
  const done = await request.post('/api/users/two-factor', { data: { code: await freshCode(key) } })
  expect(done.ok(), await done.text()).toBe(true)
  return { secret: key, recoveryCodes: ((await done.json()).recoveryCodes || []) as string[] }
}
