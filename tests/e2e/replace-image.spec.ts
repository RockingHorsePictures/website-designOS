import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'

// Replace image on the media screen (src/editor/MediaActions.tsx) saves unsaved edits first, so
// the reload that shows the new file loses nothing.
const png = (width: number, height: number, background: string) =>
  sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer()

test('replacing an image keeps unsaved edits', async ({ page }, info) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `${info.project.name}-${Date.now()}`
  const created = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: `replace-${stamp}.png`,
        mimeType: 'image/png',
        buffer: await png(32, 24, '#336699'),
      },
      _payload: JSON.stringify({ alt: `Before ${stamp}` }),
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/admin/collections/media/${id}`)
    const caption = page.locator('#field-caption')
    await caption.fill(`Kept caption ${stamp}`)
    await page.locator('.dos-media-replace input[type="file"]').setInputFiles({
      name: `new-${stamp}.png`,
      mimeType: 'image/png',
      buffer: await png(64, 48, '#993333'),
    })
    // The page reloads showing the new file, with the caption that was not yet saved.
    await expect(page.getByRole('heading', { name: `new-${stamp}.png`, level: 1 })).toBeVisible()
    await expect(page.locator('#field-caption')).toHaveValue(`Kept caption ${stamp}`)
    const doc = await (await page.request.get(`/api/media/${id}?depth=0`)).json()
    expect(doc.caption).toBe(`Kept caption ${stamp}`)
    expect(doc.width).toBe(64)
  } finally {
    await page.request.delete(`/api/media/${id}`, { headers })
  }
})
