import { expect, test, type Browser, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { freshCode, login, passwordSignIn } from '../support/auth'

// Contributors and reviewers (src/lib/roles.ts) as they see the admin. The server's rules are
// checked in scripts/test-security.ts (section 22).

async function signedInAs(page: Page, browser: Browser, role: 'contributor' | 'reviewer') {
  await login(page)
  const base = new URL(page.url()).origin
  const email = `${role}-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await page.request.post('/api/users', {
    headers: { Origin: base },
    data: { email, password, name: `A ${role}`, role },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const context = await browser.newContext({ baseURL: base, viewport: page.viewportSize() })
  const person = await context.newPage()
  await passwordSignIn(person, email, password)
  const secret = (await person.getByTestId('totp-secret').getAttribute('data-secret'))!
  await person.getByLabel('Code from your authenticator app').fill(await freshCode(secret))
  await person.getByRole('button', { name: 'Turn on two-step sign-in' }).click()
  await person.getByRole('button', { name: /continue/ }).click()
  await person.waitForURL(/\/admin/)
  return { person, context, id: (await made.json()).doc.id as number }
}

// Payload keeps a record locked for whoever opened it until their browser says otherwise, so a
// closed or still-open session can block the next person. Release this person's locks (as an
// administrator) before someone else opens the same record.
async function releaseLocks(admin: Page, userId: number) {
  const released = await admin.request.delete(
    `/api/payload-locked-documents?where[user.value][equals]=${userId}`,
    { headers: { Origin: new URL(admin.url()).origin } },
  )
  expect(released.ok(), await released.text()).toBe(true)
}

async function firstService(page: Page) {
  const found = await (await page.request.get('/api/services?limit=1&depth=0&draft=true')).json()
  return found.docs[0] as { id: number; title: string }
}

test('a reviewer reads and signs off but cannot edit, compose or publish @mobile', async ({
  page,
  browser,
}) => {
  const { person, context, id } = await signedInAs(page, browser, 'reviewer')
  try {
    await person.goto('/admin')
    await expect(person.getByRole('heading', { name: 'Recently edited' })).toBeVisible()
    await expect(person.getByRole('button', { name: /New page/ })).toHaveCount(0)
    await expect(person.getByRole('heading', { name: 'Quick actions' })).toHaveCount(0)
    await expect(person.getByText('New enquiries')).toHaveCount(0)
    await expect(person.getByRole('button', { name: 'Publish to Live' })).toBeDisabled()
    const service = await firstService(person)
    await person.goto(`/admin/collections/services/${service.id}`)
    await expect(person.locator('#field-title')).toBeDisabled()
    const claims = person.getByLabel('A person has checked factual claims')
    await expect(claims).toBeEnabled()
    // The composer sends reviewers to the record instead.
    const home = await (
      await person.request.get('/api/pages?where[slug][equals]=home&limit=1&depth=0&draft=true')
    ).json()
    await person.goto(`/admin/collections/pages/${home.docs[0].id}`)
    await expect(person.getByRole('link', { name: 'Open page composer' })).toHaveCount(0)
    await person.goto(`/editor/${home.docs[0].id}`)
    await expect(person).toHaveURL(new RegExp(`/admin/collections/pages/${home.docs[0].id}$`))
    // Approve, yes; lock, no.
    await person.getByText('Approvals & locks').click()
    await expect(person.getByRole('button', { name: 'Approve all' })).toBeVisible()
    await expect(person.getByRole('button', { name: 'Lock all' })).toBeDisabled()
  } finally {
    await context.close()
    await releaseLocks(page, id)
  }
})

test('a contributor edits and saves, but an editor approves, deletes and publishes', async ({
  page,
  browser,
}) => {
  const { person, context, id } = await signedInAs(page, browser, 'contributor')
  try {
    await person.goto('/admin')
    await expect(person.getByRole('button', { name: /New page/ })).toBeVisible()
    await expect(person.getByRole('button', { name: 'Save to Preview' })).toBeDisabled()
    await expect(person.getByRole('button', { name: 'Save to Preview' })).toHaveAttribute(
      'title',
      'Editors and administrators save to Preview and publish.',
    )
    const service = await firstService(person)
    await person.goto(`/admin/collections/services/${service.id}`)
    await expect(person.getByLabel('A person has checked factual claims')).toBeDisabled()
    const title = person.locator('#field-title')
    const original = await title.inputValue()
    await title.fill(`${original} (contributor)`)
    await person.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(person.getByText(/updated successfully/i)).toBeVisible()
    const policies = await (
      await person.request.get(`/api/protection?collection=services&id=${service.id}`)
    ).json()
    expect(policies.policies.title?.state ?? 'default').toBe('default')
    expect(policies.canApprove).toBe(false)
    // Their own new draft, which they can't delete; and no enquiries.
    const origin = new URL(person.url()).origin
    const made = await person.request.post('/api/services?draft=true', {
      headers: { Origin: origin },
      data: { title: `Contributor draft ${Date.now()}`, _status: 'draft' },
    })
    expect(made.ok(), await made.text()).toBe(true)
    const draft = (await made.json()).doc.id
    expect(
      (
        await person.request.delete(`/api/services/${draft}`, { headers: { Origin: origin } })
      ).status(),
    ).toBe(403)
    expect(
      (await page.request.delete(`/api/services/${draft}`, { headers: { Origin: origin } })).ok(),
    ).toBe(true)
    expect((await person.request.get('/api/form-submissions?limit=1')).status()).toBe(403)
    // Put the title back as the editor.
    await releaseLocks(page, id)
    await page.goto(`/admin/collections/services/${service.id}`)
    await page.locator('#field-title').fill(original)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/updated successfully/i)).toBeVisible()
  } finally {
    await context.close()
    await releaseLocks(page, id)
  }
})
