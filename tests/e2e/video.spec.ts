import { test, expect, type Page } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

const players = /^https:\/\/(player\.vimeo\.com|www\.youtube-nocookie\.com)\//
// A host of the services or any of their subdomains.
const services = /(^|\.)(vimeo\.com|youtube\.com|youtube-nocookie\.com|ytimg\.com|vimeocdn\.com)$/

// Stands in for the video services, so the test makes no outside requests and can see them.
async function watchServices(page: Page) {
  const requested: string[] = []
  page.on('request', (request) => {
    if (services.test(new URL(request.url()).hostname)) requested.push(request.url())
  })
  await page.route(players, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Player</title><p>Player</p>' }),
  )
  return requested
}

// Videos (LiteVideo, src/components/sections/LiteVideo.tsx) load their player only when played.
test('videos show a poster and load the player only when played', async ({ page, browser }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const poster = await page.request.post('/api/media', {
    headers,
    multipart: {
      _payload: JSON.stringify({ alt: `Poster ${stamp}` }),
      file: {
        name: `poster-${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 320, height: 180, channels: 3, background: '#335577' },
        })
          .png()
          .toBuffer(),
      },
    },
  })
  expect(poster.ok(), await poster.text()).toBe(true)
  const posterID: number = (await poster.json()).doc.id
  const video = (
    id: string,
    provider: string,
    videoId: string,
    title: string,
    image: number | null,
  ) => ({
    type: 'Video',
    props: {
      id,
      heading: title,
      provider,
      videoId,
      title,
      description: '',
      transcript: '',
      uploadDate: '',
      poster: { image, alt: '', decorative: false },
    },
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Videos ${stamp}`,
      slug: `videos-${stamp}`,
      summary: 'Video check.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [
          video('reel', 'vimeo', '76979871', 'Showreel', posterID),
          video('talk', 'youtube', 'dQw4w9WgXcQ', 'Conference talk', null),
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await publishWorkspace(page)
    const visitor = await browser.newPage()
    try {
      const requested = await watchServices(visitor)
      await visitor.goto(`/videos-${stamp}`)
      await visitor.waitForLoadState('networkidle')
      const main = visitor.locator('main')
      await expect(main.locator('iframe')).toHaveCount(0)
      expect(requested).toEqual([])

      // A poster: a link to the video, named for it, with a decorative image.
      const reel = main.getByRole('link', { name: 'Play video: Showreel' })
      await expect(reel).toHaveAttribute('href', 'https://vimeo.com/76979871')
      await expect(reel.locator('img')).toHaveAttribute('alt', '')
      await expect
        .poll(() => reel.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0)
      await reel.click()
      const player = main.locator('iframe[title="Showreel"]')
      await expect(player).toHaveAttribute(
        'src',
        'https://player.vimeo.com/video/76979871?dnt=1&autoplay=1',
      )
      await expect(player).toBeFocused()
      expect(requested).toEqual(['https://player.vimeo.com/video/76979871?dnt=1&autoplay=1'])

      // No poster: a plain panel with the title, played from the keyboard.
      const talk = main.getByRole('link', { name: 'Play video: Conference talk' })
      await expect(talk).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
      await expect(talk).toContainText('Conference talk')
      await talk.focus()
      await visitor.keyboard.press('Enter')
      await expect(main.locator('iframe[title="Conference talk"]')).toHaveAttribute(
        'src',
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1',
      )
    } finally {
      await visitor.close()
    }

    // Without JavaScript the link still leads to the video.
    const plain = await browser.newContext({ javaScriptEnabled: false })
    try {
      const noScript = await plain.newPage()
      await noScript.goto(`/videos-${stamp}`)
      await expect(noScript.getByRole('link', { name: 'Play video: Showreel' })).toHaveAttribute(
        'href',
        'https://vimeo.com/76979871',
      )
    } finally {
      await plain.close()
    }
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${posterID}`, { headers })
  }
})
