import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Activity (src/editor/Activity.tsx, src/lib/activity.ts): a person's change listed with what the
// field said before and after, reached from the record's own Activity link.
test('the activity log shows a change with before and after, from the record @mobile', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const title = `Activity ${Date.now()}`
  const made = await page.request.post('/api/pages?draft=true', {
    headers,
    data: { title, slug: title.toLowerCase().replace(/\W+/g, '-'), summary: 'Before words.' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = (await made.json()) as { doc: { id: number } }
  try {
    const saved = await page.request.patch(`/api/pages/${doc.id}?draft=true`, {
      headers,
      data: { summary: 'After words.' },
    })
    expect(saved.ok(), await saved.text()).toBe(true)
    // The record's own Activity link (phones reach Activity from the menu instead).
    if (test.info().project.name === 'mobile')
      await page.goto(`/admin/activity?collection=pages&id=${doc.id}`)
    else {
      await page.goto(`/admin/collections/pages/${doc.id}`)
      await page.locator('a.dos-record-activity').click()
    }
    await expect(page).toHaveURL(new RegExp(`/admin/activity\\?collection=pages&id=${doc.id}$`))
    await expect(page.getByText(`Page #${doc.id}`, { exact: false })).toBeVisible()
    const entry = page.getByRole('listitem').filter({ hasText: 'changed page' }).first()
    await expect(entry).toContainText(`“${title}”`)
    const change = entry.getByRole('listitem').filter({ hasText: 'Summary' })
    await expect(change.locator('del')).toHaveText('Before: Before words.')
    await expect(change.locator('ins')).toHaveText('After: After words.')
    await expect(page.getByRole('listitem').filter({ hasText: 'added page' }).first()).toBeVisible()
    await page.screenshot({
      path: test.info().outputPath('activity.png'),
      fullPage: true,
    })
    await page.getByRole('button', { name: 'Show everything' }).click()
    await expect(page).toHaveURL(/\/admin\/activity\?$|\/admin\/activity$/)
  } finally {
    await page.request.delete(`/api/pages/${doc.id}`, { headers })
  }
})
