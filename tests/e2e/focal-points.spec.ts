import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// A focal point set in Media reaches every rendering of the image (src/lib/focal.ts), so any crop
// keeps it in view.
test('focal points set in Media reach the page and the composer', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const media = (await (await page.request.get('/api/media?limit=1&depth=0')).json()).docs[0]
  test.skip(!media, 'No image in the seed')
  const original = { focalX: media.focalX ?? 50, focalY: media.focalY ?? 50 }
  const setFocal = async (focal: { focalX: number; focalY: number }) => {
    const res = await page.request.patch(`/api/media/${media.id}`, { headers, data: focal })
    expect(res.ok(), await res.text()).toBe(true)
  }
  const stamp = Date.now()
  const slug = `focal-${stamp}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Focal ${stamp}`,
      slug,
      summary: 'Focal point check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Media',
            props: {
              id: 'm',
              media: { image: media.id, alt: 'A test image', decorative: false },
              caption: '',
              size: 'content',
            },
          },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await setFocal({ focalX: 20, focalY: 80 })
    await page.goto(`/api/preview?collection=pages&id=${id}`)
    await expect(page).toHaveURL(new RegExp(`/workspace-preview/${slug}$`))
    await expect(page.getByRole('img', { name: 'A test image' })).toHaveCSS(
      'object-position',
      '20% 80%',
    )
    await page.goto(`/editor/${id}`)
    await expect(
      page.frameLocator('iframe').first().getByRole('img', { name: 'A test image' }),
    ).toHaveCSS('object-position', '20% 80%')
  } finally {
    await setFocal(original)
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
