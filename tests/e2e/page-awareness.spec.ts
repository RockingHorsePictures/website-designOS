import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Per-page awareness: list badges, the edit screen's "On the site" box, the composer's links and
// the signed-in edit bar on the public site (src/lib/site-state.ts).
test('a page shows where it is in Preview and on Live, everywhere it is edited @mobile', async ({
  page,
  browser,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  await publishWorkspace(page)
  const slug = `aware-${Date.now()}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: { title: `Aware ${slug}`, slug, summary: 'Per-page awareness check.' },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    // A new page: not in Preview, not on Live.
    await page.goto('/admin/collections/pages')
    const row = page.getByRole('row').filter({ hasText: `Aware ${slug}` })
    await expect(row.getByText('Not on Live yet', { exact: true })).toBeVisible()
    await expect(
      page
        .getByRole('row')
        .filter({ hasText: 'Section library' })
        .getByText(/since Live|on Live/),
    ).toHaveCount(0)
    await page.goto(`/admin/collections/pages/${id}`)
    const box = page.getByRole('region', { name: 'This page on the site' })
    await expect(box).toContainText('Saved edits are not in Preview yet.')
    await expect(box.getByText('Not in Preview yet', { exact: true })).toBeVisible()
    await expect(box.getByText('Not on Live yet', { exact: true })).toBeVisible()
    await expect(box.getByRole('link', { name: 'Edit this page in the composer' })).toHaveAttribute(
      'href',
      new RegExp(`^/editor/${id}`),
    )

    // Published: the box links to its address in Preview and on Live.
    await publishWorkspace(page)
    await page.reload()
    await expect(box).toContainText('Live shows this version.')
    await expect(box.getByRole('link', { name: 'Open in Preview ↗' })).toHaveAttribute(
      'href',
      `/preview/${slug}`,
    )
    await expect(box.getByRole('link', { name: 'Open on Live ↗' })).toHaveAttribute(
      'href',
      `/${slug}`,
    )

    // Edited after publishing: lists and the box say so; the composer links to both versions.
    const edited = await page.request.patch(`/api/pages/${id}`, {
      headers,
      data: { summary: 'Per-page awareness check, edited.' },
    })
    expect(edited.ok()).toBe(true)
    await page.goto('/admin/collections/pages')
    await expect(row.getByText('Changed since Live')).toBeVisible()
    await page.goto(`/editor/${id}`)
    const composer = page.getByRole('navigation', { name: 'This page on the site' })
    await expect(composer.getByRole('link', { name: 'Open on Live ↗' })).toHaveAttribute(
      'href',
      `/${slug}`,
    )
    await expect(composer.getByRole('link', { name: 'Open in Preview ↗' })).toHaveAttribute(
      'href',
      `/preview/${slug}`,
    )

    // On the public site, a signed-in person gets a bar back to the editor.
    await page.goto(`/${slug}`)
    const bar = page.getByRole('navigation', { name: 'Edit this site' })
    await expect(bar.getByRole('link', { name: 'Edit this page' })).toHaveAttribute(
      'href',
      `/admin/collections/pages/${id}`,
    )
    await expect(bar.getByRole('link', { name: 'Open in composer' })).toHaveAttribute(
      'href',
      `/editor/${id}`,
    )
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.goto(`/preview/${slug}`)
    await expect(bar.getByRole('link', { name: 'Edit this page' })).toBeVisible()

    // A visitor who isn't signed in sees no bar, even with a leftover mark, and the mark goes.
    const visitor = await browser.newContext()
    try {
      const anonymous = await visitor.newPage()
      await anonymous.addInitScript(() => {
        if (!sessionStorage.getItem('seeded')) {
          sessionStorage.setItem('seeded', '1')
          localStorage.setItem('designos-editor', '1')
        }
      })
      const refused = anonymous.waitForResponse((r) =>
        r.url().includes('/api/publication/edit-link'),
      )
      await anonymous.goto(new URL(`/${slug}`, page.url()).toString())
      expect((await refused).status()).toBe(401)
      await expect(anonymous.getByRole('navigation', { name: 'Edit this site' })).toHaveCount(0)
      await expect
        .poll(() => anonymous.evaluate(() => localStorage.getItem('designos-editor')))
        .toBeNull()
    } finally {
      await visitor.close()
    }
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
