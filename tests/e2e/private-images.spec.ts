import { type Locator } from '@playwright/test'
import { expect, test } from '../support/test'
import sharp from 'sharp'
import { login } from '../support/auth'

// An image not yet in any release is private: only a signed-in browser can load it. The composer
// canvas and the workspace preview load it directly rather than through the image optimizer,
// which fetches without the person's session (SectionData.privateMedia).
const loaded = (image: Locator) =>
  expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth), {
      timeout: 15_000,
    })
    .toBeGreaterThan(0)

test('unreleased images show in the composer and the workspace preview', async ({
  page,
  undo,
}, info) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `${info.project.name}-${Date.now()}`
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: `private-${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 120, height: 80, channels: 3, background: '#2d6a4f' },
        })
          .png()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt: `Unreleased ${stamp}` }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const media = (await uploaded.json()).doc as { id: number; url: string }
  // Not released: a visitor cannot load it.
  const anonymous = await page.request.fetch(media.url, { headers: { Cookie: '' } })
  expect(anonymous.status()).toBe(403)
  const slug = `private-${stamp}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Private ${stamp}`,
      slug,
      summary: 'Unreleased image check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Media',
            props: {
              id: 'p',
              media: { image: media.id, alt: '', decorative: false },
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
  undo(async () => {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await page.request.delete(`/api/media/${media.id}`, { headers })
  })
  await page.goto(`/editor/${id}`)
  await loaded(
    page
      .frameLocator('iframe')
      .first()
      .getByRole('img', { name: `Unreleased ${stamp}` }),
  )
  await page.goto(`/api/preview?collection=pages&id=${id}`)
  await expect(page).toHaveURL(new RegExp(`/workspace-preview/${slug}$`))
  await loaded(page.getByRole('img', { name: `Unreleased ${stamp}` }))
})
