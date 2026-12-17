import { expect, test } from '@playwright/test'
import pg from 'pg'
import sharp from 'sharp'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Images on the site: each upload gets a blur placeholder and a 1200×630 sharing crop, only the
// first large image on a page is preloaded, and the optimizer sends AVIF or WebP.
test('images blur up, preload only the opening image, and share a 1200×630 crop', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  // Two halves of different colours, so the crop and the placeholder have something to show.
  const image = await sharp({
    create: { width: 1600, height: 1000, channels: 3, background: '#1d4ed8' },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 800, height: 1000, channels: 3, background: '#f59e0b' },
        })
          .png()
          .toBuffer(),
        left: 800,
        top: 0,
      },
    ])
    .png()
    .toBuffer()
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: { name: `images-${stamp}.png`, mimeType: 'image/png', buffer: image },
      _payload: JSON.stringify({ alt: `Opening image ${stamp}` }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const media = (await uploaded.json()).doc
  expect(media.placeholder).toMatch(/^data:image\/webp;base64,/)
  expect(media.sizes.social).toMatchObject({ width: 1200, height: 630 })
  // A client cannot set the placeholder.
  const forged = await page.request.patch(`/api/media/${media.id}`, {
    headers,
    data: { placeholder: 'data:image/png;base64,Zm9yZ2Vk' },
  })
  expect((await forged.json()).doc.placeholder).toBe(media.placeholder)

  const use = { image: media.id, alt: '', decorative: false }
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Images ${stamp}`,
      slug: `images-${stamp}`,
      summary: 'Image loading check.',
      _status: 'published',
      seo: { socialImage: media.id },
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Hero',
            props: {
              id: 'hero',
              eyebrow: '',
              heading: 'Opening',
              body: '',
              media: use,
              primary: { label: '', href: '' },
              secondary: { label: '', href: '' },
              layout: 'stacked',
            },
          },
          { type: 'Text', props: { id: 't', heading: 'Middle', body: 'Words', width: 'narrow' } },
          { type: 'Media', props: { id: 'later', media: use, caption: '', size: 'content' } },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await publishWorkspace(page)
    const html = await (await page.request.get(`/images-${stamp}`)).text()
    const images = [...html.matchAll(/<img\b[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => tag.includes(`Opening image ${stamp}`))
    expect(images).toHaveLength(2)
    const [opening, later] = images
    // The opening image loads at once, first; the later one waits until it is near the screen.
    expect(opening).toContain('fetchPriority="high"')
    expect(opening).not.toContain('loading="lazy"')
    expect(later).toContain('loading="lazy"')
    expect(later).not.toContain('fetchPriority')
    expect(html.match(/<link rel="preload" as="image"/g)).toHaveLength(1)
    // Both blur up from the stored placeholder while they load.
    for (const tag of images)
      expect(tag).toMatch(/background-image:url\(&quot;data:image\/svg\+xml/)
    // Sharing uses the crop.
    expect(html).toMatch(
      new RegExp(`<meta property="og:image" content="[^"]*images-${stamp}-1200x630\\.png"`),
    )

    // The optimizer sends AVIF to browsers that take it, and WebP to the rest.
    const src = (opening.match(/ src="([^"]+)"/) || [])[1].replaceAll('&amp;', '&')
    expect(src).toMatch(/^\/_next\/image\?/)
    const as = async (accept: string) =>
      (await page.request.get(src, { headers: { Accept: accept } })).headers()['content-type']
    expect(await as('image/avif,image/webp,*/*')).toBe('image/avif')
    expect(await as('image/webp,*/*')).toBe('image/webp')
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${media.id}`, { headers })
  }
})

// An image uploaded before placeholders and the sharing crop existed gets both when its focal
// point is moved in Media (Edit Image), and the crop follows the new focal point.
test('an older image gets its placeholder and sharing crop from Edit Image in Media', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  // Blue on the left half, orange on the right.
  const image = await sharp({
    create: { width: 3000, height: 1000, channels: 3, background: '#0000ff' },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 1500, height: 1000, channels: 3, background: '#ff8800' },
        })
          .png()
          .toBuffer(),
        left: 1500,
        top: 0,
      },
    ])
    .png()
    .toBuffer()
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: { name: `older-${Date.now()}.png`, mimeType: 'image/png', buffer: image },
      _payload: JSON.stringify({ alt: 'Older image', focalX: 5, focalY: 50 }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const media = (await uploaded.json()).doc
  // Mostly blue or mostly orange: the crop follows the focal point.
  const side = async (url: string) => {
    const [red, , blue] = (
      await sharp(Buffer.from(await (await page.request.get(url)).body())).stats()
    ).channels
    return red.mean > blue.mean ? 'orange' : 'blue'
  }
  expect(await side(media.sizes.social.url)).toBe('blue')
  // As it was stored before this release.
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    await db.query(
      `UPDATE media SET placeholder = NULL, sizes_social_url = NULL, sizes_social_width = NULL,
         sizes_social_height = NULL, sizes_social_mime_type = NULL, sizes_social_filesize = NULL,
         sizes_social_filename = NULL WHERE id = $1`,
      [media.id],
    )
  } finally {
    await db.end()
  }
  try {
    await page.goto(`/admin/collections/media/${media.id}`)
    await page.getByRole('button', { name: 'Edit Image' }).click()
    // Payload's image editor: its X % box has no programmatic label.
    await page.getByText('X %', { exact: true }).getByRole('spinbutton').fill('95')
    await page.getByRole('button', { name: 'Apply Changes' }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect
      .poll(async () => {
        const doc = await (await page.request.get(`/api/media/${media.id}?depth=0`)).json()
        return doc.sizes?.social?.url ? doc : null
      })
      .toBeTruthy()
    const doc = await (await page.request.get(`/api/media/${media.id}?depth=0`)).json()
    expect(doc.focalX).toBe(95)
    expect(doc.sizes.social).toMatchObject({ width: 1200, height: 630 })
    expect(await side(doc.sizes.social.url)).toBe('orange')
    expect(doc.placeholder).toMatch(/^data:image\/webp;base64,/)
  } finally {
    await page.request.delete(`/api/media/${media.id}`, { headers })
  }
})
