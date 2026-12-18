import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Search engines confirm the IndexNow key at the site root, where it covers every page and
// robots.txt doesn't block it (src/proxy.ts). CI sets a test key.
test('the IndexNow key is served at /<key>.txt, and nothing else is', async ({ request }) => {
  const key = process.env.INDEXNOW_KEY
  test.skip(!key, 'Set INDEXNOW_KEY to check the key file.')
  const served = await request.get(`/${key}.txt`)
  expect(served.status()).toBe(200)
  expect(await served.text()).toBe(key)
  expect((await request.get('/not-the-key-0000.txt')).status()).toBe(404)
})

// A video is listed for search engines with a thumbnail: a Vimeo video's comes from its poster,
// and without one it isn't listed (thumbnailUrl is required).
test('a Vimeo video is listed with its poster as the thumbnail', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: `poster-${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 640, height: 360, channels: 3, background: '#224466' },
        })
          .png()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt: 'A film still' }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const poster = (await uploaded.json()).doc as { id: number; url: string }
  const video = (id: string, image: number | null) => ({
    type: 'Video',
    props: {
      id,
      heading: '',
      provider: 'vimeo',
      videoId: id === 'with-poster' ? '76979871' : '22439234',
      title: `Film ${id}`,
      description: 'What the film shows.',
      transcript: '',
      uploadDate: '2026-01-01',
      poster: { image, alt: '', decorative: false },
    },
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Videos ${stamp}`,
      slug: `videos-${stamp}`,
      summary: 'Two films.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [video('with-poster', poster.id), video('without-poster', null)],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const doc = (await created.json()).doc as { id: number }
  try {
    await publishWorkspace(page)
    await page.goto(`/videos-${stamp}`)
    const graph = (await page.locator('script[type="application/ld+json"]').allTextContents())
      .map((text) => JSON.parse(text) as { '@graph'?: Record<string, string>[] })
      .flatMap((schema) => schema['@graph'] ?? [])
    const videos = graph.filter((n) => n['@type'] === 'VideoObject')
    expect(videos.map((v) => v.name)).toEqual(['Film with-poster'])
    expect(videos[0].embedUrl).toBe('https://player.vimeo.com/video/76979871')
    // Live serves the release's copy of the image (/api/release-files/…).
    expect(videos[0].thumbnailUrl).toMatch(new RegExp(`/poster-${stamp}\\.png$`))
    expect((await page.request.get(videos[0].thumbnailUrl)).ok()).toBe(true)
  } finally {
    await page.request.delete(`/api/pages/${doc.id}`, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${poster.id}`, { headers })
  }
})
