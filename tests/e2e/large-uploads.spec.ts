import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'

// Images over the hosted upload limit are shrunk in the browser before upload
// (src/lib/fit-upload.ts): from the composer's picker and from Media's own upload field.
const noisy = (width: number, height: number) =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: '#808080',
      noise: { type: 'gaussian', mean: 128, sigma: 40 },
    },
  })

test('large images are shrunk to fit the upload limit', async ({ page }, info) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `${info.project.name}-${Date.now()}`
  const jpeg = await noisy(4000, 3000).jpeg({ quality: 100 }).toBuffer()
  const png = await noisy(4500, 3000).png().toBuffer()
  expect(jpeg.length).toBeGreaterThan(4_000_000)
  expect(png.length).toBeGreaterThan(4_000_000)
  const created: number[] = []
  const newPage = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Large ${stamp}`,
      slug: `large-${stamp}`,
      summary: 'Large upload check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Media',
            props: {
              id: 'big',
              media: { image: null, alt: '', decorative: false },
              caption: 'Large caption',
              size: 'content',
            },
          },
        ],
      },
    },
  })
  expect(newPage.ok(), await newPage.text()).toBe(true)
  const pageID: number = (await newPage.json()).doc.id
  try {
    // From the composer's picker.
    await page.goto(`/editor/${pageID}`)
    await page.frameLocator('iframe').first().getByText('Large caption').click()
    await page
      .getByRole('group', { name: 'Image', exact: true })
      .getByRole('button', { name: 'Choose image' })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Choose an image' })
    await expect(dialog.getByText(/Images up to 4 MB upload as they are/)).toBeVisible()
    await dialog
      .locator('.dos-media-upload input[type="file"]')
      .setInputFiles({ name: `phone-${stamp}.jpg`, mimeType: 'image/jpeg', buffer: jpeg })
    // The shrunk upload is chosen, closing the picker.
    await expect(dialog).toHaveCount(0, { timeout: 60_000 })
    const fromPicker = (
      await (
        await page.request.get(`/api/media?where[filename][like]=phone-${stamp}&depth=0&limit=1`)
      ).json()
    ).docs[0]
    created.push(fromPicker.id)
    expect(fromPicker.mimeType).toBe('image/jpeg')
    expect(fromPicker.filesize).toBeLessThanOrEqual(4_000_000)
    expect(Math.max(fromPicker.width, fromPicker.height)).toBeLessThanOrEqual(4096)

    // From Media's own upload field: Save waits, and a PNG becomes WebP, at most 4096px across
    // (smaller when, like this noise, it still would not fit).
    await page.goto('/admin/collections/media/create')
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({ name: `scan-${stamp}.png`, mimeType: 'image/png', buffer: png })
    await expect(page.getByText(/^Shrunk scan-.* to fit the upload limit\.$/)).toBeVisible({
      timeout: 60_000,
    })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/collections\/media\/\d+/, { timeout: 60_000 })
    const id = Number(page.url().match(/media\/(\d+)/)?.[1])
    created.push(id)
    const fromForm = await (await page.request.get(`/api/media/${id}?depth=0`)).json()
    expect(fromForm.mimeType).toBe('image/webp')
    expect(fromForm.width).toBeLessThanOrEqual(4096)
    expect(fromForm.filesize).toBeLessThanOrEqual(4_000_000)

    // Bulk Upload uses the same form for each file, so it is shrunk there too.
    await page.goto('/admin/collections/media')
    await page.getByRole('button', { name: 'Bulk Upload' }).click()
    await page
      .locator('input[type="file"]')
      .last()
      .setInputFiles([{ name: `bulk-${stamp}.jpg`, mimeType: 'image/jpeg', buffer: jpeg }])
    await expect(page.getByText(/^Shrunk bulk-.* to fit the upload limit\.$/)).toHaveCount(1, {
      timeout: 60_000,
    })
    await page.getByRole('button', { name: 'Save', exact: true }).last().click()
    await expect
      .poll(
        async () =>
          (
            await (
              await page.request.get(
                `/api/media?where[filename][like]=bulk-${stamp}&depth=0&limit=1`,
              )
            ).json()
          ).docs[0] ?? null,
        { timeout: 60_000 },
      )
      .not.toBeNull()
    const fromBulk = (
      await (
        await page.request.get(`/api/media?where[filename][like]=bulk-${stamp}&depth=0&limit=1`)
      ).json()
    ).docs[0]
    created.push(fromBulk.id)
    expect(fromBulk.filesize).toBeLessThanOrEqual(4_000_000)
  } finally {
    await page.request.delete(`/api/pages/${pageID}`, { headers })
    for (const id of created) await page.request.delete(`/api/media/${id}`, { headers })
  }
})
