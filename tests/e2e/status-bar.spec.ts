import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// The status bar on every admin screen: Edits → Preview → Live, its three states, and "What
// changed" from the workspace to Preview and from Preview to Live, deletions included.
test('the status bar follows an edit from the workspace to Preview to Live @mobile', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  await publishWorkspace(page)
  const bar = page.getByRole('region', { name: 'Site status' })
  const marker = `status-${Date.now()}`
  let id: number | undefined
  try {
    await page.goto('/admin/collections/pages')
    await expect(bar).toContainText('All edits in Preview')
    await expect(bar.getByRole('button', { name: 'Save to Preview', exact: true })).toBeDisabled()
    await expect(bar.getByRole('button', { name: 'Publish to Live', exact: true })).toBeDisabled()
    // The bar fits a phone screen without widening the page.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)

    // 1. An edit that isn't in Preview yet.
    const created = await page.request.post('/api/pages', {
      headers,
      data: { title: `Status ${marker}`, slug: marker, summary: 'Status bar check.' },
    })
    expect(created.ok(), await created.text()).toBe(true)
    id = (await created.json()).doc.id
    await page.reload()
    await expect(bar).toContainText('1 edit not in Preview')
    await bar.getByRole('button', { name: 'What changed', exact: true }).click()
    const changes = page.getByRole('dialog', { name: 'What changed' })
    const edits = changes.getByRole('region', { name: /Edits not in Preview/ })
    await expect(edits.getByRole('link', { name: `Status ${marker}` })).toHaveAttribute(
      'href',
      `/admin/collections/pages/${id}`,
    )
    await expect(edits.getByText('New', { exact: true })).toBeVisible()
    await changes.getByRole('button', { name: 'Close' }).click()

    // 2. Saved to Preview, not yet Live.
    await bar.getByRole('button', { name: 'Save to Preview', exact: true }).click()
    await expect(bar.getByRole('status')).toContainText('Saved to Preview')
    await expect(bar).toContainText('All edits in Preview')
    await expect(bar.getByRole('button', { name: 'Publish to Live', exact: true })).toBeEnabled()

    // 3. A change in the workspace on top: a field-level change and, once deleted, a removal.
    await page.request.patch(`/api/pages/${id}`, {
      headers,
      data: { summary: 'Status bar check, edited.' },
    })
    await page.reload()
    await bar.getByRole('button', { name: 'What changed', exact: true }).click()
    await expect(changes.getByRole('region', { name: /Edits not in Preview/ })).toContainText(
      'Status bar check, edited.',
    )
    await expect(changes).toContainText(
      new RegExp(`Preview v\\d+ was saved (just now|\\d+ min ago) by ${process.env.SEED_EMAIL}`),
    )
    await expect(
      changes.getByRole('region', { name: /In Preview, not on Live/ }).getByRole('link', {
        name: `Status ${marker}`,
      }),
    ).toBeVisible()
    await changes.getByRole('button', { name: 'Close' }).click()
    expect((await page.request.delete(`/api/pages/${id}`, { headers })).ok()).toBe(true)
    id = undefined
    await page.reload()
    await bar.getByRole('button', { name: 'What changed', exact: true }).click()
    const removed = changes.getByRole('region', { name: /Edits not in Preview/ })
    await expect(removed.getByText('Removed', { exact: true })).toBeVisible()
    await expect(removed.getByText(`Status ${marker}`)).toBeVisible()
    await expect(removed.getByRole('link', { name: `Status ${marker}` })).toHaveCount(0)
    await changes.getByRole('button', { name: 'Close' }).click()

    // 4. Published: Live has the Preview; the deletion still waits in the workspace.
    await bar.getByRole('button', { name: 'Publish to Live', exact: true }).click()
    await bar.getByRole('button', { name: 'Publish now', exact: true }).click()
    await expect(bar.getByRole('status')).toContainText('Published to Live')
    await expect(bar).toContainText('1 edit not in Preview')
    await expect(bar.getByRole('button', { name: 'Publish to Live', exact: true })).toBeDisabled()
  } finally {
    if (id) await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
