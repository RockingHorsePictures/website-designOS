import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { apiSignIn, login } from '../support/auth'

// A new administrator is a security alert on administrators' Overview (not editors').
test('administrators see new administrators on Overview; editors do not', async ({
  page,
  browser,
}) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const make = async (role: 'admin' | 'editor') => {
    const email = `alerts-${role}-${Date.now()}@example.test`
    const password = randomBytes(18).toString('base64url')
    const res = await page.request.post('/api/users', {
      headers,
      data: { email, password, name: `Alerts ${role}`, role },
    })
    expect(res.ok(), await res.text()).toBe(true)
    return { email, password, id: (await res.json()).doc.id as number }
  }
  const admin = await make('admin')
  const editor = await make('editor')
  const context = await browser.newContext({ baseURL: base })
  try {
    await page.goto('/admin')
    const alerts = page.getByRole('status', { name: 'Security alerts' })
    await expect(alerts).toContainText('Check these changes were expected')
    await expect(alerts).toContainText(`Created account ${admin.email} (admin)`)
    await expect(alerts).not.toContainText(editor.email)
    await expect(alerts.getByRole('link', { name: 'Audit log' })).toHaveAttribute(
      'href',
      /audit-log\?where\[alert\]\[equals\]=true/,
    )

    await apiSignIn(context.request, editor.email, editor.password)
    const editorPage = await context.newPage()
    await editorPage.goto('/admin')
    await expect(editorPage.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(editorPage.getByRole('status', { name: 'Security alerts' })).toHaveCount(0)
  } finally {
    await context.close()
    for (const { id } of [admin, editor]) await page.request.delete(`/api/users/${id}`, { headers })
  }
})
