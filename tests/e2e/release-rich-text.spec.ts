import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Rich text (Lexical) on the site reads the release being shown: images appear, links to other
// content go to its address, and a link to something not on Live is plain text
// (src/components/site/SiteRichText.tsx).
const text = (value: string) => ({
  type: 'text',
  text: value,
  format: 0,
  detail: 0,
  mode: 'normal',
  style: '',
  version: 1,
})
const block = { format: '', indent: 0, version: 1, direction: 'ltr' as const }
const link = (label: string, fields: Record<string, unknown>) => ({
  ...block,
  type: 'link',
  version: 3,
  fields: { newTab: false, ...fields },
  children: [text(label)],
})

test('rich text shows images and links to other content, as released', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `rich-${Date.now()}`
  // Its own image: whatever else is in the library may be too small to load as a picture (the
  // browser treats a lazy 1×1 image as a placeholder and never finishes loading it).
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: `${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 64, height: 48, channels: 3, background: '#336699' },
        })
          .png()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt: `Rich text image ${stamp}` }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const media = (await uploaded.json()).doc as { id: number; alt: string }
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc.id as number
  }
  const target = await create('/api/pages', {
    title: `Target ${stamp}`,
    slug: `${stamp}-target`,
    summary: 'Linked from rich text.',
  })
  // Left out of releases, so never on Live or Preview.
  const draft = await create('/api/pages', {
    title: `Draft ${stamp}`,
    slug: `${stamp}-draft`,
    summary: 'Not on Live.',
    includeInSite: false,
  })
  const post = await create('/api/posts', {
    title: `Rich ${stamp}`,
    slug: stamp,
    summary: 'Rich text check.',
    body: {
      root: {
        ...block,
        type: 'root',
        children: [
          {
            ...block,
            type: 'paragraph',
            textFormat: 0,
            children: [
              text('Read '),
              link('the target page', {
                linkType: 'internal',
                doc: { relationTo: 'pages', value: target },
              }),
              text(', '),
              link('a draft page', {
                linkType: 'internal',
                doc: { relationTo: 'pages', value: draft },
              }),
              text(' and '),
              link('an external site', { linkType: 'custom', url: 'https://example.com/' }),
            ],
          },
          {
            ...block,
            type: 'upload',
            version: 3,
            relationTo: 'media',
            value: media.id,
            fields: null,
          },
        ],
      },
    },
  })
  try {
    await publishWorkspace(page)
    for (const prefix of ['', '/preview']) {
      await page.goto(`${prefix}/blog/${stamp}`)
      const main = page.locator('main')
      await expect(main.getByRole('link', { name: 'the target page' })).toHaveAttribute(
        'href',
        `${prefix}/${stamp}-target`,
      )
      await expect(main.getByText('a draft page')).toBeVisible()
      await expect(main.getByRole('link', { name: 'a draft page' })).toHaveCount(0)
      await expect(main.getByRole('link', { name: 'an external site' })).toHaveAttribute(
        'href',
        'https://example.com/',
      )
      const image = main.locator('figure img')
      await expect(image).toHaveCount(1)
      await expect(image).toHaveAttribute('alt', media.alt || '')
      // Loaded lazily: scroll to it, then it loads.
      await image.scrollIntoViewIfNeeded()
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
        .toBeGreaterThan(0)
      await expect(main).not.toContainText('unknown node')
    }
  } finally {
    await page.request.delete(`/api/posts/${post}`, { headers })
    for (const id of [target, draft]) await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${media.id}`, { headers })
  }
})
