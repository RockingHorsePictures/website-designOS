import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Find and replace (src/editor/FindReplace.tsx, src/lib/find-replace.ts): a preview with before
// and after, locked fields kept and labelled, a confirmation, and the change saved to the
// workspace.
test('find and replace previews, keeps locked fields and changes the rest @mobile', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const word = `Qx${Date.now()}`
  const made = await page.request.post('/api/pages?draft=true', {
    headers,
    data: { title: `${word} page`, slug: word.toLowerCase(), summary: `We are ${word} today.` },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = (await made.json()) as { doc: { id: number } }
  const protection = `/api/protection?collection=pages&id=${doc.id}`
  const lock = async (state: string) => {
    const { updatedAt } = await (await page.request.get(protection)).json()
    const res = await page.request.post(protection, {
      headers,
      data: { field: 'title', state, updatedAt },
    })
    expect(res.ok(), await res.text()).toBe(true)
  }
  await lock('locked')
  try {
    await page.goto('/admin/find-replace')
    await page.getByLabel('Find', { exact: true }).fill(word)
    await page.getByLabel('Replace with').fill('Northwind')
    await page.getByRole('button', { name: 'Find', exact: true }).click()
    const results = page.getByRole('region', { name: new RegExp(`1 record with “${word}”`) })
    await expect(results).toBeVisible()
    await expect(results).toContainText('Locked: won’t change')
    await expect(results.locator('ins')).toHaveText('After: We are Northwind today.')
    await page.getByRole('button', { name: 'Replace in 1 record…' }).click()
    await expect(page.getByRole('group', { name: 'Confirm' })).toContainText(
      'Replace 1 match in 1 record with “Northwind”?',
    )
    await page.getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Changed' })).toContainText(
      'Changed 1 record.',
    )
    const saved = (await (
      await page.request.get(`/api/pages/${doc.id}?draft=true&depth=0`)
    ).json()) as { title: string; summary: string }
    expect(saved.summary).toBe('We are Northwind today.')
    expect(saved.title).toBe(`${word} page`)
  } finally {
    await lock('default')
    await page.request.delete(`/api/pages/${doc.id}`, { headers })
  }
})
