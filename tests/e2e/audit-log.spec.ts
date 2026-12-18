import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { apiSignIn, login, seedEmail } from '../support/auth'

type Entry = { action: string; summary: string; actorEmail?: string | null }

test('the audit log records sign-ins, approvals and deletions, for administrators only', async ({
  page,
  browser,
}) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const log = async (action: string) => {
    const res = await page.request.get(
      `/api/audit-log?where[action][equals]=${action}&sort=-createdAt&limit=100&depth=0`,
    )
    expect(res.ok(), await res.text()).toBe(true)
    return (await res.json()).docs as Entry[]
  }

  // The administrator's own sign-in: the password, then the two-step code.
  expect((await log('sign-in')).some((e) => e.actorEmail === seedEmail())).toBe(true)
  expect((await log('second-step')).some((e) => e.actorEmail === seedEmail())).toBe(true)

  // A refused sign-in, for an address nobody has.
  const stranger = `nobody-${Date.now()}@example.test`
  const anonymous = await browser.newContext({ baseURL: base })
  try {
    const refused = await anonymous.request.post('/api/users/login', {
      data: { email: stranger, password: 'not-the-password-123' },
    })
    expect(refused.status()).toBe(401)
  } finally {
    await anonymous.close()
  }
  expect((await log('sign-in-refused')).some((e) => e.summary.includes(stranger))).toBe(true)

  // An approval and its removal through the approvals API, then deleting the page.
  const title = `Audit ${Date.now()}`
  const made = await page.request.post('/api/pages', {
    headers,
    data: { title, slug: title.toLowerCase().replace(/\W+/g, '-'), summary: 'Audit log test.' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = (await made.json()) as { doc: { id: number } }
  const protection = `/api/protection?collection=pages&id=${doc.id}`
  // (Editing a field already marks it approved; the log records the explicit controls.)
  const set = async (field: string, state: string) => {
    const { updatedAt } = await (await page.request.get(protection)).json()
    const res = await page.request.post(protection, {
      headers,
      data: { field, state, updatedAt },
    })
    expect(res.ok(), await res.text()).toBe(true)
  }
  for (const state of ['default', 'approved', 'locked', 'default']) await set('title', state)
  const on = `on page #${doc.id} “${title}”`
  expect((await log('approved')).map((e) => e.summary)).toContain(`Approved “Title” ${on}`)
  expect((await log('locked')).map((e) => e.summary)).toContain(`Locked “Title” ${on}`)
  const removed = (await log('unlocked')).map((e) => e.summary)
  expect(removed).toContain(`Removed the approval from “Title” ${on}`)
  expect(removed).toContain(`Removed the lock from “Title” ${on}`)
  expect((await page.request.delete(`/api/pages/${doc.id}`, { headers })).ok()).toBe(true)
  expect(
    (await log('deleted')).some(
      (e) => e.summary === `Deleted page #${doc.id} “${title}”` && e.actorEmail === seedEmail(),
    ),
  ).toBe(true)

  // An editor cannot read the log, and nobody can add to it.
  const email = `audit-editor-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const editor = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Audit editor', role: 'editor' },
  })
  expect(editor.ok(), await editor.text()).toBe(true)
  const editorID = (await editor.json()).doc.id
  const context = await browser.newContext({ baseURL: base })
  try {
    await apiSignIn(context.request, email, password)
    expect((await context.request.get('/api/audit-log')).status()).toBe(403)
  } finally {
    await context.close()
  }
  const forged = await page.request.post('/api/audit-log', {
    headers,
    data: { action: 'deleted', summary: 'forged' },
  })
  expect(forged.status()).toBe(403)
  expect(
    (await log('account-created')).some(
      (e) => e.summary === `Created account ${email} (editor)` && e.actorEmail === seedEmail(),
    ),
  ).toBe(true)
  expect((await page.request.delete(`/api/users/${editorID}`, { headers })).ok()).toBe(true)

  // The administrator's screen lists entries, newest first, with no way to add one.
  await page.goto('/admin/collections/audit-log')
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible()
  await expect(page.getByText(`Deleted account #${editorID} “${email}”`)).toBeVisible()
  await expect(page.getByRole('link', { name: /create new/i })).toHaveCount(0)
})
