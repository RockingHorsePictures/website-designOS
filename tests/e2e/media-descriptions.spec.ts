import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'

// The media list finds images by description and shows which still need one
// (src/cms/collections/Media.ts, src/editor/MediaFilters.tsx).
test('the media list searches descriptions and filters images that need one', async ({
  page,
}, info) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `${info.project.name}-${Date.now()}`
  const upload = async (name: string, alt: string) => {
    const res = await page.request.post('/api/media', {
      headers,
      multipart: {
        file: {
          name,
          mimeType: 'image/png',
          buffer: await sharp({
            create: { width: 32, height: 24, channels: 3, background: '#336699' },
          })
            .png()
            .toBuffer(),
        },
        _payload: JSON.stringify({ alt }),
      },
    })
    expect(res.ok(), await res.text()).toBe(true)
    return (await res.json()).doc as { id: number; filename: string }
  }
  const described = await upload(`described-${stamp}.png`, `Lighthouse at dawn ${stamp}`)
  const bare = await upload(`bare-${stamp}.png`, 'temporary')
  // Clearing the description marks the image as needing one.
  expect(
    (await page.request.patch(`/api/media/${bare.id}`, { headers, data: { alt: '' } })).ok(),
  ).toBe(true)
  try {
    await page.goto('/admin/collections/media')
    const table = page.locator('table')
    await expect(table.getByRole('columnheader', { name: 'Image description' })).toBeVisible()
    await expect(table.getByRole('columnheader', { name: 'Description source' })).toBeVisible()

    // Search by description.
    await page.getByPlaceholder(/Search by/).fill(`Lighthouse at dawn ${stamp}`)
    await expect(page).toHaveURL(/search=/)
    await expect(table.getByRole('row').filter({ hasText: described.filename })).toHaveCount(1)
    await expect(table.getByRole('row').filter({ hasText: bare.filename })).toHaveCount(0)

    // One click to the images that need a description, with a count.
    await page.goto('/admin/collections/media')
    const filters = page.getByRole('navigation', { name: 'Image descriptions' })
    const needs = filters.getByRole('link', { name: /^Needs a description \d+$/ })
    await expect(needs).toBeVisible()
    await needs.click()
    await expect(page).toHaveURL(/altSource/)
    await expect(filters.getByRole('link', { name: /^Needs a description/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(table.getByRole('row').filter({ hasText: bare.filename })).toHaveCount(1)
    await expect(table.getByRole('row').filter({ hasText: described.filename })).toHaveCount(0)
  } finally {
    for (const id of [described.id, bare.id])
      await page.request.delete(`/api/media/${id}`, { headers })
  }
})
