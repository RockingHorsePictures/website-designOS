import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Edits have one Save. Payload's draft/publish split, status label and per-record scheduling are
// hidden: the site goes to Preview, then Live, from the status bar (docs: EDITOR_GUIDE.md).
test('a page has one Save, which keeps the edit as the current version @mobile', async ({
  page,
}) => {
  await login(page)
  const created = await page.request.post('/api/pages', {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      title: `One save ${Date.now()}`,
      slug: `one-save-${Date.now()}`,
      summary: 'A page for checking the one Save button.',
      _status: 'draft',
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const { doc } = await created.json()
  try {
    await page.goto(`/admin/collections/pages/${doc.id}`)
    const save = page.getByRole('button', { name: 'Save', exact: true })
    await expect(save).toBeVisible()
    await expect(save).toBeInViewport()
    await expect(
      page.getByRole('button', {
        name: /^(Save Draft|Save to workspace|Publish|Publish changes|Schedule Publish|Unpublish)$/i,
      }),
    ).toHaveCount(0)
    await expect(page.getByText('Status:', { exact: false })).toHaveCount(0)
    // The record was a draft, so Save is ready without changes, and makes it the current version.
    await save.click()
    await expect
      .poll(async () => (await (await page.request.get(`/api/pages/${doc.id}`)).json())._status)
      .toBe('published')
    await page.locator('#field-summary').fill('Changed and saved with the keyboard.')
    await page.keyboard.press('ControlOrMeta+s')
    await expect
      .poll(async () => (await (await page.request.get(`/api/pages/${doc.id}`)).json()).summary)
      .toBe('Changed and saved with the keyboard.')
    await expect(save).toBeDisabled()
  } finally {
    await page.request.delete(`/api/pages/${doc.id}`, {
      headers: { Origin: new URL(page.url()).origin },
    })
  }
})

test('lists offer no bulk publish or unpublish', async ({ page }) => {
  await login(page)
  await page.goto('/admin/collections/pages')
  await page.locator('input[type="checkbox"]').first().check()
  await expect(page.getByRole('button', { name: /^Delete/ })).toBeVisible()
  for (const name of [/^Publish$/, /^Unpublish$/, /^Save$/, /^Move to draft$/, /^Edit$/])
    await expect(page.getByRole('button', { name })).toHaveCount(0)
})
