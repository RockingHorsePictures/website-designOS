import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'

// The composer's image picker (src/editor/MediaPicker.tsx): the whole library with thumbnails,
// search, folders and paging, upload in place, and the canvas showing the choice at once.
const png = (background: string) =>
  sharp({ create: { width: 32, height: 24, channels: 3, background } })
    .png()
    .toBuffer()

test('the composer picks images from the whole library and uploads in place', async ({
  page,
}, info) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin }
  const stamp = `${info.project.name}-${Date.now()}`
  const folder = (await (
    await page.request.post('/api/payload-folders', {
      headers,
      data: { name: `Picker ${stamp}`, folderType: ['media'] },
    })
  ).json()) as { doc: { id: number } }
  const upload = async (name: string, alt: string, inFolder?: number) =>
    (
      (await (
        await page.request.post('/api/media', {
          headers,
          multipart: {
            file: { name, mimeType: 'image/png', buffer: await png('#336699') },
            _payload: JSON.stringify({ alt, ...(inFolder ? { folder: inFolder } : {}) }),
          },
        })
      ).json()) as { doc: { id: number } }
    ).doc.id
  const wanted = await upload(`wanted-${stamp}.png`, `Harbour at dusk ${stamp}`, folder.doc.id)
  // More than one page of images, so paging is needed to see them all.
  const filler: number[] = []
  for (let i = 0; i < 25; i++) filler.push(await upload(`filler-${stamp}-${i}.png`, `Filler ${i}`))
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Picker ${stamp}`,
      slug: `picker-${stamp}`,
      summary: 'Image picker check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Media',
            props: {
              id: 'pic',
              media: { image: null, alt: '', decorative: false },
              caption: 'Picker caption',
              size: 'content',
            },
          },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  let uploaded: number | undefined
  try {
    await page.goto(`/editor/${id}`)
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toBeVisible()
    const preview = page.frameLocator('iframe').first()
    await preview.getByText('Picker caption').click()
    const field = page.getByRole('group', { name: 'Image', exact: true })
    await expect(field).toContainText('No image')
    await field.getByRole('button', { name: 'Choose image' }).click()
    const dialog = page.getByRole('dialog', { name: 'Choose an image' })
    const images = dialog.getByRole('list', { name: 'Images' }).getByRole('listitem')
    // Newest first, a page at a time.
    await expect(images).toHaveCount(24)
    await dialog.getByRole('button', { name: 'Show more images' }).click()
    await expect.poll(() => images.count()).toBeGreaterThan(24)
    // Search and folders narrow the library.
    await dialog.getByRole('searchbox', { name: 'Search images' }).fill(`Harbour at dusk ${stamp}`)
    await expect(images).toHaveCount(1)
    await dialog.getByRole('searchbox', { name: 'Search images' }).fill('')
    await dialog.getByLabel('Folder').selectOption(String(folder.doc.id))
    await expect(images).toHaveCount(1)
    await dialog.getByRole('button', { name: `Harbour at dusk ${stamp}` }).click()
    await expect(dialog).toHaveCount(0)
    await expect(field).toContainText(`Harbour at dusk ${stamp}`)
    // The canvas shows it straight away.
    await expect(preview.locator('img').first()).toBeVisible()

    // Upload in place: the new image is chosen.
    await field.getByRole('button', { name: 'Change image' }).click()
    const response = page.waitForResponse(
      (r) => r.url().includes('/api/media') && r.request().method() === 'POST',
    )
    await dialog.locator('input[type=file]').setInputFiles({
      name: `in-place-${stamp}.png`,
      mimeType: 'image/png',
      buffer: await png('#993366'),
    })
    uploaded = ((await (await response).json()) as { doc: { id: number } }).doc.id
    await expect(dialog).toHaveCount(0)
    await expect(field).toContainText('No description yet')

    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()
    expect(stored.composition.content[0].props.media.image).toBe(uploaded)
    // Reopened, the page's own images load with it: the canvas and the field show the image.
    await page.reload()
    await expect(preview.locator('img').first()).toHaveAttribute('src', /in-place-/)
    await preview.getByText('Picker caption').click()
    await expect(field.locator('img')).toHaveAttribute('src', /in-place-/)
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    for (const media of [wanted, ...filler, ...(uploaded ? [uploaded] : [])])
      await page.request.delete(`/api/media/${media}`, { headers })
    await page.request.delete(`/api/payload-folders/${folder.doc.id}`, { headers })
  }
})
