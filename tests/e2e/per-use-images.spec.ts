import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'

// Each use of an image can set its own focal point and a different image for phones
// (src/editor/FocalField.tsx, MediaImage in src/components/sections).
const png = (width: number, height: number, background: string) =>
  sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer()

test('a use of an image sets its own focal point and phone image', async ({ page }, info) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `${info.project.name}-${Date.now()}`
  const upload = async (name: string, alt: string, buffer: Buffer) => {
    const res = await page.request.post('/api/media', {
      headers,
      multipart: {
        file: { name, mimeType: 'image/png', buffer },
        _payload: JSON.stringify({ alt }),
      },
    })
    expect(res.ok(), await res.text()).toBe(true)
    return (await res.json()).doc as { id: number; filename: string }
  }
  const wide = await upload(
    `wide-${stamp}.png`,
    `Wide harbour ${stamp}`,
    await png(400, 225, '#336699'),
  )
  const tall = await upload(
    `tall-${stamp}.png`,
    `Tall harbour ${stamp}`,
    await png(225, 400, '#993333'),
  )
  const slug = `art-${stamp}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Art ${stamp}`,
      slug,
      summary: 'Art direction check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Media',
            props: {
              id: 'art',
              media: { image: wide.id, alt: '', decorative: false },
              caption: 'Art caption',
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
    await page.goto(`/editor/${id}`)
    await page.frameLocator('iframe').first().getByText('Art caption').click()

    // Click the part to keep in view, then nudge it with the keyboard.
    const focal = page.getByRole('group', { name: 'Focal point here' })
    await expect(focal).toContainText('Using the focal point set in Media.')
    const picker = focal.getByRole('button', { name: /^Focal point:/ })
    const box = (await picker.boundingBox())!
    await picker.click({ position: { x: box.width * 0.2, y: box.height * 0.8 } })
    await expect(focal).toContainText('Set for this use.')
    await picker.press('ArrowRight')
    await expect(picker).toHaveAccessibleName(/^Focal point: 25% across, 80% down/)

    // A different image for phones.
    await page
      .getByRole('group', { name: 'Image on phones (optional)' })
      .getByRole('button', { name: 'Choose image' })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Choose an image' })
    await dialog.getByRole('searchbox', { name: 'Search images' }).fill(`Tall harbour ${stamp}`)
    await dialog.getByRole('button', { name: `Tall harbour ${stamp}` }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = (await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json())
      .composition.content[0].props.media
    expect(stored).toMatchObject({ image: wide.id, phoneImage: tall.id, focal: { x: 25, y: 80 } })

    // The page shows the wide image with this use's focal point, and the tall one on phones.
    await page.goto(`/api/preview?collection=pages&id=${id}`)
    await expect(page).toHaveURL(new RegExp(`/workspace-preview/${slug}$`))
    const image = page.locator('picture.dos-art img')
    await expect(image).toHaveCSS('object-position', '25% 80%')
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.currentSrc))
      .toContain(`wide-${stamp}`)
    await page.setViewportSize({ width: 390, height: 800 })
    await page.reload()
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.currentSrc))
      .toContain(`tall-${stamp}`)
    await expect(image).toHaveCSS('object-position', '50% 50%')
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    for (const m of [wide, tall]) await page.request.delete(`/api/media/${m.id}`, { headers })
  }
})
