import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { apiSignIn, login, seedEmail } from '../support/auth'

// Locks (src/cms/protection.ts, src/app/api/protection/route.ts): a badge beside each field, a
// locked field read-only at once without reloading, the whole record in one click, refusals that
// name the field, and who may unlock.
test('locks show on the field, make it read-only at once, and name themselves when refused', async ({
  page,
  browser,
}) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const slug = `locks-${Date.now()}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: { title: `Locks ${slug}`, slug, summary: 'Lock check.' },
  })
  const id: number = (await created.json()).doc.id
  const email = `locks-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const editor = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Locks editor', role: 'editor' },
  })
  expect(editor.ok(), await editor.text()).toBe(true)
  const editorID = (await editor.json()).doc.id
  const other = await browser.newContext({ baseURL: base })
  try {
    await page.goto(`/admin/collections/pages/${id}`)
    const summary = page.getByRole('textbox', { name: /^Summary/ })
    await expect(summary).toBeEditable()
    await page.getByText('Approvals & locks', { exact: true }).click()
    await page.getByLabel('Summary approval', { exact: true }).selectOption('locked')
    await expect(page.getByRole('status').filter({ hasText: '“Summary”: Locked' })).toBeVisible()
    // No reload: the form shows the lock.
    await expect(summary).not.toBeEditable()
    await expect(
      page.getByRole('link', { name: new RegExp(`^Locked by ${seedEmail()}`) }),
    ).toBeVisible()

    // Changes and deletion are refused by name, saying who locked it.
    const change = await page.request.patch(`/api/pages/${id}`, {
      headers,
      data: { summary: 'Changed.' },
    })
    expect(change.status()).toBe(423)
    expect((await change.json()).errors[0].message).toBe(
      `“Summary” is locked by ${seedEmail()}. Ask them or an administrator to unlock it in Approvals & locks before changing it.`,
    )
    const removed = await page.request.delete(`/api/pages/${id}`, { headers })
    expect(removed.status()).toBe(423)
    expect(await removed.text()).toContain('This has locked content (“Summary”)')

    // The whole record in one click.
    await page.getByRole('button', { name: 'Lock all', exact: true }).click()
    await expect(
      page.getByRole('status').filter({ hasText: 'Every field is locked.' }),
    ).toBeVisible()
    await expect(page.getByRole('textbox', { name: /^Title/ })).not.toBeEditable()
    await page.getByRole('button', { name: 'Unlock all', exact: true }).click()
    await expect(
      page.getByRole('status').filter({ hasText: 'Every approval and lock was removed.' }),
    ).toBeVisible()
    await expect(summary).toBeEditable()
    await expect(page.getByRole('link', { name: /^Locked by/ })).toHaveCount(0)

    // Admins-only unlocking: an editor can lock and ask, not unlock.
    const settings = await page.request.post('/api/globals/site-settings', {
      headers,
      data: { unlocking: 'admins' },
    })
    expect(settings.ok(), await settings.text()).toBe(true)
    await apiSignIn(other.request, email, password)
    const current = async () =>
      (await (await other.request.get(`/api/protection?collection=pages&id=${id}`)).json()) as {
        updatedAt: string
        canUnlock: boolean
      }
    const set = async (data: Record<string, unknown>) =>
      other.request.post(`/api/protection?collection=pages&id=${id}`, {
        headers,
        data: { ...data, updatedAt: (await current()).updatedAt },
      })
    expect((await current()).canUnlock).toBe(false)
    expect((await set({ field: 'summary', state: 'locked' })).ok()).toBe(true)
    const refused = await set({ field: 'summary', state: 'default' })
    expect(refused.status()).toBe(403)
    expect((await refused.json()).error).toContain('Only administrators can unlock on this site')
    expect((await set({ request: 'summary' })).ok()).toBe(true)
    // Only administrators may change who can unlock.
    const own = await other.request.post('/api/globals/site-settings', {
      headers,
      data: { unlocking: 'editors' },
    })
    expect(
      (await (await page.request.get('/api/globals/site-settings?depth=0')).json()).unlocking,
    ).toBe('admins')
    expect(own.status()).toBeLessThan(500)
    const log = await (
      await page.request.get(
        `/api/audit-log?where[action][equals]=unlock-requested&sort=-createdAt&limit=1&depth=0`,
      )
    ).json()
    expect(log.docs[0].summary).toBe(`Asked to unlock “Summary” on page #${id} “Locks ${slug}”`)
    expect(log.docs[0].actorEmail).toBe(email)
  } finally {
    await other.close()
    await page.request.post('/api/globals/site-settings', {
      headers,
      data: { unlocking: 'editors' },
    })
    const latest = await (
      await page.request.get(`/api/protection?collection=pages&id=${id}`)
    ).json()
    await page.request.post(`/api/protection?collection=pages&id=${id}`, {
      headers,
      data: { all: 'default', updatedAt: latest.updatedAt },
    })
    await page.request.delete(`/api/pages/${id}`, { headers })
    await page.request.delete(`/api/users/${editorID}`, { headers })
  }
})

test('upload system fields are not offered for locking', async ({ page }) => {
  await login(page)
  const media = await (await page.request.get('/api/media?limit=1&depth=0')).json()
  test.skip(!media.docs.length, 'No image to check')
  const info = await (
    await page.request.get(`/api/protection?collection=media&id=${media.docs[0].id}`)
  ).json()
  const names = info.fields.map((field: { name: string }) => field.name)
  expect(names).toContain('alt')
  for (const name of ['filename', 'mimeType', 'filesize', 'width', 'height', 'sizes', 'url'])
    expect(names).not.toContain(name)
})
