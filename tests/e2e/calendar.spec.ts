import { test, expect } from '@playwright/test'
import { login } from '../support/auth'

// Admin → Calendar: blog posts by the day they show as published; people who edit move them.
test('the calendar shows posts by day and moves one to another day @mobile', async ({
  page,
}, testInfo) => {
  const stamp = `cal${Date.now()}`
  const phone = testInfo.project.name === 'mobile'
  await login(page)
  const origin = { Origin: new URL(page.url()).origin }
  const now = new Date()
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const created = await page.request.post('/api/posts', {
    headers: origin,
    data: {
      title: `Calendar ${stamp}`,
      slug: stamp,
      summary: 'A post for the calendar.',
      date: new Date(`${month}-10T12:00:00`).toISOString(),
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const post = (await created.json()).doc as { id: number }
  try {
    await page.goto(`/admin/calendar?month=${month}`)
    const view = phone ? page.locator('.dos-calendar__agenda') : page.locator('.dos-calendar__grid')
    const entry = view.locator('.dos-calendar__post').filter({ hasText: `Calendar ${stamp}` })
    await expect(entry).toContainText('Not on Live yet')
    await expect(entry.getByRole('link', { name: `Calendar ${stamp}` })).toHaveAttribute(
      'href',
      `/admin/collections/posts/${post.id}`,
    )
    // On the 10th: in the grid, its cell is the one labelled with that day.
    if (!phone) await expect(entry.locator('xpath=ancestor::td')).toContainText('10')
    else await expect(entry.locator('xpath=ancestor::li[h3]/h3')).toContainText('10')
    await page.screenshot({ path: testInfo.outputPath('calendar.png'), fullPage: true })

    await entry.getByRole('button', { name: `Move Calendar ${stamp} to another day` }).click()
    await entry.getByLabel(`New publication date for Calendar ${stamp}`).fill(`${month}-20`)
    await entry.getByRole('button', { name: 'Save date' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Moved to' })).toBeVisible()
    const moved = view.locator('.dos-calendar__post').filter({ hasText: `Calendar ${stamp}` })
    if (!phone) await expect(moved.locator('xpath=ancestor::td')).toContainText('20')
    else await expect(moved.locator('xpath=ancestor::li[h3]/h3')).toContainText('20')
    const saved = await (await page.request.get(`/api/posts/${post.id}`)).json()
    expect(new Date(saved.date).getDate()).toBe(20)

    // Months move back and forward, and the address keeps the month.
    await page.getByRole('button', { name: /Next/ }).click()
    await expect(page).toHaveURL(/month=\d{4}-\d{2}/)
    await expect(
      view.locator('.dos-calendar__post').filter({ hasText: `Calendar ${stamp}` }),
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'This month' }).click()
    await expect(
      view.locator('.dos-calendar__post').filter({ hasText: `Calendar ${stamp}` }),
    ).toBeVisible()
  } finally {
    await page.request.delete(`/api/posts/${post.id}`, { headers: origin })
  }
})
