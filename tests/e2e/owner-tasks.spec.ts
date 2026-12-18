import { randomBytes } from 'node:crypto'
import { request as http, type Page } from '@playwright/test'
import { expect, test } from '../support/test'
import { apiSignIn, login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Owner tasks from EDITOR_GUIDE.md done the way a person does them, in the admin, with no code
// or AI: restoring an earlier version of one record, changing your own password, Site Settings
// (a language, the announcement bar, the page-not-found message), inviting an administrator,
// and moving, duplicating and removing sections in the composer. Other tasks in the guide have
// their own specs (docs/TESTING.md lists them).

const origin = (page: Page) => ({ Origin: new URL(page.url()).origin })

test('Versions restores an earlier record into the workspace and leaves Live alone', async ({
  page,
  undo,
}) => {
  await login(page)
  const headers = origin(page)
  const stamp = Date.now()
  const created = await page.request.post('/api/services', {
    headers,
    data: { title: `Old ${stamp}`, slug: `versions-${stamp}`, summary: 'The first wording.' },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  undo(() => page.request.delete(`/api/services/${id}`, { headers }))
  const renamed = await page.request.patch(`/api/services/${id}`, {
    headers,
    data: { title: `New ${stamp}`, summary: 'The second wording.' },
  })
  expect(renamed.ok(), await renamed.text()).toBe(true)
  await publishWorkspace(page)

  // Versions → the first version → Restore as draft.
  await page.goto(`/admin/collections/services/${id}/versions`)
  const rows = page.getByRole('rowgroup').last().getByRole('row')
  await expect(rows.first()).toContainText('Current')
  await rows.last().getByRole('link').click()
  await expect(page.getByRole('heading', { name: 'Compare Versions' })).toBeVisible()
  await expect(page.getByText(`Old ${stamp}`).first()).toBeVisible()
  await page.getByRole('button', { name: 'Restore as draft' }).click()
  const confirm = page.getByRole('dialog', { name: 'restore-version' })
  await expect(confirm).toContainText('You are about to restore this Service')
  await confirm.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/collections/services/${id}$`))
  await expect(page.locator('#field-title')).toHaveValue(`Old ${stamp}`)

  // The workspace has the old wording; Live keeps what was published until the next publish.
  const draft = await (await page.request.get(`/api/services/${id}?draft=true&depth=0`)).json()
  expect(draft).toMatchObject({ title: `Old ${stamp}`, summary: 'The first wording.' })
  const visitor = await http.newContext({ baseURL: new URL(page.url()).origin })
  try {
    const live = await visitor.get(`/services/versions-${stamp}`)
    expect(live.status()).toBe(200)
    const html = await live.text()
    expect(html).toContain(`New ${stamp}`)
    expect(html).not.toContain(`Old ${stamp}`)
  } finally {
    await visitor.dispose()
  }
})

test('a person changes their own password on their account page', async ({
  page,
  browser,
  undo,
}) => {
  await login(page)
  const headers = origin(page)
  const base = headers.Origin
  const email = `own-password-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Own password', role: 'editor' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const id: number = (await made.json()).doc.id
  const own = await browser.newContext({ baseURL: base })
  undo(async () => {
    await own.close()
    await page.request.delete(`/api/users/${id}`, { headers })
  })
  await apiSignIn(own.request, email, password)
  const tab = await own.newPage()
  await tab.goto('/admin/account')
  await tab.getByRole('button', { name: 'Change Password' }).click()
  const next = `Changed-${randomBytes(12).toString('base64url')}`
  await tab.getByLabel('New Password').fill(next)
  await tab.getByLabel('Confirm Password').fill(next)
  // Payload checks the two passwords match once the form has taken in the last keystroke; a
  // person moving on to Save gives it that moment, so the test leaves the field and waits too.
  await tab.getByLabel('Confirm Password').press('Tab')
  await tab.waitForLoadState('networkidle')
  const [saved] = await Promise.all([
    tab.waitForResponse(
      (r) => new URL(r.url()).pathname === `/api/users/${id}` && r.request().method() === 'PATCH',
    ),
    tab.getByRole('button', { name: 'Save', exact: true }).click(),
  ])
  expect(saved.ok(), await saved.text()).toBe(true)

  const fresh = await http.newContext({ baseURL: base })
  try {
    const old = await fresh.post('/api/users/login', { data: { email, password } })
    expect(old.status()).toBe(401)
    const signedIn = await fresh.post('/api/users/login', { data: { email, password: next } })
    expect(signedIn.ok(), await signedIn.text()).toBe(true)
  } finally {
    await fresh.dispose()
  }
})

test('Site Settings: a language, the announcement bar and the not-found message, set in the form', async ({
  page,
  undo,
}) => {
  await login(page)
  const headers = origin(page)
  const stamp = Date.now()
  const before = await (await page.request.get('/api/globals/site-settings?depth=0')).json()
  undo(async () => {
    const restored = await page.request.post('/api/globals/site-settings', {
      headers,
      data: {
        languages: before.languages ?? [],
        announcement: before.announcement,
        notFound: before.notFound,
      },
    })
    expect(restored.ok(), await restored.text()).toBe(true)
    await publishWorkspace(page)
  })

  await page.goto('/admin/globals/site-settings')
  const languages = page.locator('.field-type', { hasText: 'Additional languages' }).first()
  await languages.getByRole('combobox').click()
  // The picker's own option: the admin's language <select> lists Français too, once a site has it.
  await page.locator('.rs__option', { hasText: 'Français' }).click()

  await page.getByText('Announcement bar', { exact: true }).click({ force: true })
  await page.locator('#field-announcement__enabled').check()
  await page.locator('#field-announcement__text').fill(`Open day ${stamp}`)
  await page.locator('#field-announcement__linkLabel').fill('Book a place')
  await page.locator('#field-announcement__linkURL').fill('/contact')
  await page.getByText('Page not found (404)', { exact: true }).click({ force: true })
  await page.locator('#field-notFound__heading').fill(`Nothing here ${stamp}`)
  const [saved] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/api/globals/site-settings') && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ])
  expect(saved.ok(), await saved.text()).toBe(true)

  // A language selector now appears in the admin.
  await page.reload()
  await expect(page.getByRole('button', { name: /Locale/i }).first()).toBeVisible()

  await publishWorkspace(page)
  const visitor = await page.context().browser()!.newContext({ baseURL: headers.Origin })
  try {
    const site = await visitor.newPage()
    await site.goto('/')
    const bar = site.getByRole('complementary', { name: /announcement/i })
    await expect(bar).toContainText(`Open day ${stamp}`)
    await expect(bar.getByRole('link', { name: 'Book a place' })).toHaveAttribute(
      'href',
      '/contact',
    )
    const french = await site.goto('/fr')
    expect(french?.status()).toBe(200)
    await expect(site.locator('html')).toHaveAttribute('lang', 'fr')
    const gone = await site.goto(`/no-page-${stamp}`)
    expect(gone?.status()).toBe(404)
    await expect(site.getByRole('heading', { level: 1 })).toHaveText(`Nothing here ${stamp}`)
  } finally {
    await visitor.close()
  }
})

test('an administrator invites another administrator', async ({ page, undo }) => {
  await login(page)
  const headers = origin(page)
  const email = `invited-admin-${Date.now()}@example.test`
  await page.goto('/admin')
  await page.getByRole('button', { name: /Invite a teammate/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Invite a teammate' })
  await dialog.getByLabel('Name').fill('Ada Admin')
  await dialog.getByLabel('Email').fill(email)
  await dialog.getByRole('combobox', { name: 'Role' }).selectOption('admin')
  await dialog.getByRole('button', { name: 'Send invitation' }).click()
  await expect(dialog.getByRole('status').first()).toContainText('send Ada Admin this link')
  const users = await (
    await page.request.get(`/api/users?where[email][equals]=${encodeURIComponent(email)}&depth=0`)
  ).json()
  expect(users.docs).toHaveLength(1)
  undo(() => page.request.delete(`/api/users/${users.docs[0].id}`, { headers }))
  expect(users.docs[0].role).toBe('admin')
})

test('in the composer, sections move, duplicate and go', async ({ page, undo }) => {
  await login(page)
  const headers = origin(page)
  const stamp = Date.now()
  const intro = (id: string) => ({
    type: 'Intro',
    props: { id, heading: `Heading ${id}`, body: 'Text', style: 'plain' },
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Arrange ${stamp}`,
      slug: `arrange-${stamp}`,
      summary: 'Arranging sections.',
      composition: { root: { props: {} }, content: [intro('a'), intro('b'), intro('c')] },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  undo(() => page.request.delete(`/api/pages/${id}`, { headers }))
  const stored = async () =>
    (
      (await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()) as {
        composition: { content: { props: { heading: string } }[] }
      }
    ).composition.content.map((s) => s.props.heading)
  // Each change settles (a drop animates first), then the composer reports it; then Save.
  const save = async () => {
    await expect(page.getByTestId('composer-status')).toHaveText('Unsaved changes')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
  }

  await page.goto(`/editor/${id}`)
  const preview = page.frameLocator('iframe').first()
  // Drag the last section above the first.
  const section = (heading: string) => preview.getByRole('button', { name: new RegExp(heading) })
  await expect(section('Heading c')).toBeVisible()
  // Measure the preview only once its sections show: until it is laid out it has no box.
  const frame = (await page.locator('iframe').first().boundingBox())!
  const from = (await section('Heading c').boundingBox())!
  const to = (await section('Heading a').boundingBox())!
  const x = frame.x + frame.width / 2
  await page.mouse.move(x, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, from.y + from.height / 2 - 10, { steps: 5 })
  await page.mouse.move(x, to.y + 4, { steps: 25 })
  await page.mouse.up()
  await expect(section('Heading').first()).toContainText('Heading c')
  await save()
  expect(await stored()).toEqual(['Heading c', 'Heading a', 'Heading b'])

  // Duplicate the middle one, then remove the original.
  await preview.getByText('Heading a').click()
  await preview.getByRole('button', { name: 'Duplicate' }).click()
  await save()
  expect(await stored()).toEqual(['Heading c', 'Heading a', 'Heading a', 'Heading b'])
  await preview.getByText('Heading b').click()
  await preview.getByRole('button', { name: 'Delete' }).click()
  await save()
  expect(await stored()).toEqual(['Heading c', 'Heading a', 'Heading a'])
})
