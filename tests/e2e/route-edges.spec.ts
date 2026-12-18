import { expect, test } from '../support/test'
import sharp from 'sharp'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Routes no other test reached (npm run test:coverage found them).

// A small site's sitemap is one page. /sitemap/<n>.xml serves the pages of a sitemap index once
// it isn't, so page 1 is the same list, and anything past the end, or not a page, is not found.
test('sitemap pages serve the same entries as the sitemap, and nothing past the end', async ({
  request,
}) => {
  const sitemap = await (await request.get('/sitemap.xml')).text()
  const index = [...sitemap.matchAll(/<sitemap><loc>[^<]*\/sitemap\/(\d+)\.xml<\/loc>/g)]
  const first = await request.get('/sitemap/1.xml')
  expect(first.status()).toBe(200)
  expect(first.headers()['content-type']).toContain('application/xml')
  const page = await first.text()
  if (index.length) expect(page).toContain('<urlset')
  else expect(page).toBe(sitemap)
  const pages = Math.max(1, index.length)
  for (const path of [`/sitemap/${pages + 1}.xml`, '/sitemap/0.xml', '/sitemap/one.xml'])
    expect((await request.get(path)).status(), path).toBe(404)
})

// Pages without their own sharing image get a generated one, 1200×630, from the Live release.
test('the generated sharing image is a 1200×630 PNG of the Live site', async ({ page }) => {
  await login(page)
  await publishWorkspace(page)
  const image = await page.request.get('/og?path=/')
  expect(image.status()).toBe(200)
  expect(image.headers()['content-type']).toBe('image/png')
  expect(await sharp(await image.body()).metadata()).toMatchObject({
    format: 'png',
    width: 1200,
    height: 630,
  })
})

// Without a Google client, Sign in with Google is off: both of its routes say so and set nothing.
test('Sign in with Google is off until it is set up', async ({ request }) => {
  test.skip(
    Boolean(process.env.GOOGLE_CLIENT_ID),
    'This server has Google sign-in set up; the unit tests cover it.',
  )
  for (const path of ['/api/auth/google', '/api/auth/google/callback?code=x&state=y']) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(404)
    expect(await response.text()).toBe('Google sign-in is not set up.')
    expect(response.headers()['set-cookie']).toBeUndefined()
  }
})
