import { expect, test } from '@playwright/test'
import pg from 'pg'
import { login } from '../support/auth'

// Server errors on Overview (src/editor/ServerErrors.tsx, src/lib/error-log.ts): editors see each
// group with where and how often it happened, the bell announces a new one, and Mark fixed moves
// it out of the open list. Recording from real requests is covered by scripts/test-error-log.ts.
test('editors see server errors on Overview and in the bell, and mark them fixed @mobile', async ({
  page,
  request,
}) => {
  expect((await request.get('/api/errors')).status()).toBe(403)
  await login(page)
  const origin = new URL(page.url()).origin
  await page.request.post('/api/notifications', { headers: { Origin: origin } })
  const message = `Cannot read properties of undefined (reading 'title') ${test.info().project.name}`
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO designos_errors (fingerprint, name, message, route, kind, method, path, count, first_seen, last_seen)
     VALUES ($1, 'TypeError', $2, '/(frontend)/[[...path]]', 'render', 'GET', '/services/web-design', 3, now(), now())
     RETURNING id`,
    [`e2e-${Date.now()}-${Math.random()}`, message],
  )
  try {
    await page.goto('/admin')
    const panel = page.getByRole('region', { name: 'Server errors' })
    const group = panel.getByRole('listitem').filter({ hasText: message })
    await expect(group).toBeVisible()
    await expect(group).toContainText('Page · /services/web-design')
    await expect(group).toContainText('3 times')

    const bell = page.getByRole('button', { name: /^Notifications, \d+ new$/ })
    await bell.click()
    const notifications = page.getByRole('region', { name: 'Notifications' })
    await expect(
      notifications.getByRole('link', { name: `New server error: ${message}`, exact: false }),
    ).toBeVisible()
    await page.keyboard.press('Escape')

    await group.getByRole('button', { name: 'Mark fixed' }).click()
    await expect(group).toContainText('Marked fixed')
    await expect(group.getByRole('button', { name: 'Mark fixed' })).toHaveCount(0)
    const fixed = await db.query(`SELECT fixed_at FROM designos_errors WHERE id = $1`, [rows[0].id])
    expect(fixed.rows[0].fixed_at).toBeTruthy()
  } finally {
    await db.query(`DELETE FROM designos_errors WHERE id = $1`, [rows[0].id])
    await db.end()
  }
})
