import { expect, test, type APIRequestContext } from '@playwright/test'
import sharp from 'sharp'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Private Preview (src/lib/preview-access.ts) from every side a visitor who is not signed in could
// try: the page, its files, the workspace view, the CMS API, forged and malformed share links. A
// valid share link opens Preview and nothing more. (Share-link creation, revoking and expiry are
// covered in publishing.spec.ts and tests/unit/preview-access.test.ts.)
test('Preview stays private to visitors, whatever they send', async ({ page, browser }) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const stamp = Date.now()
  const marker = `Preview-only heading ${stamp}`
  const slug = `preview-only-${stamp}`

  const upload = await page.request.post('/api/media', {
    headers,
    multipart: {
      _payload: JSON.stringify({ alt: `Preview-only image ${stamp}` }),
      file: {
        name: `preview-only-${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 24, height: 24, channels: 3, background: '#aa3355' },
        })
          .png()
          .toBuffer(),
      },
    },
  })
  expect(upload.ok(), await upload.text()).toBe(true)
  const media = (await upload.json()).doc
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: 'Preview only',
      slug,
      summary: 'Saved to Preview, not Live.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [
          { type: 'Text', props: { id: 'only', heading: marker, body: 'Draft', width: 'narrow' } },
          // Releases carry only the files their content uses.
          {
            type: 'Media',
            props: {
              id: 'art',
              media: { image: media.id, alt: '', decorative: false },
              caption: 'Preview-only image',
              size: 'content',
            },
          },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const pageDoc = (await created.json()).doc
  // Save to Preview only.
  const state = await (await page.request.get('/api/publication')).json()
  const saved = await page.request.post('/api/publication', {
    headers,
    data: { action: 'preview', expected: state.preview },
  })
  expect(saved.ok(), await saved.text()).toBe(true)
  const { preview: previewRelease, live: liveRelease } = await (
    await page.request.get('/api/publication')
  ).json()
  expect(previewRelease).not.toBe(liveRelease)
  const file = `/api/release-files/${previewRelease}/media/${media.filename}`

  // Signed in: Preview shows it, kept out of search engines and shared caches.
  const own = await page.request.get(`/preview/${slug}`)
  expect(await own.text()).toContain(marker)
  expect(own.headers()['x-robots-tag']).toContain('noindex')
  expect(own.headers()['cache-control']).toContain('no-store')
  const ownFile = await page.request.get(file)
  expect(ownFile.status()).toBe(200)
  expect(ownFile.headers()['cache-control']).toContain('no-store')

  const shared = await page.request.post('/api/preview-access', {
    headers,
    data: { action: 'share', days: 1 },
  })
  expect(shared.ok(), await shared.text()).toBe(true)
  const shareURL = new URL((await shared.json()).url)
  const token = shareURL.searchParams.get('share')!

  // What a visitor without a valid link gets, however they ask.
  async function shutOut(visitor: APIRequestContext, label: string) {
    const previewPage = await visitor.get(`/preview/${slug}`)
    expect(new URL(previewPage.url()).pathname, label).toBe('/preview-access')
    expect(await previewPage.text(), label).not.toContain(marker)
    expect((await visitor.get(file)).status(), label).toBe(404)
    await expectNoWorkspace(visitor, label)
  }
  // Preview access (even a share link) never opens the workspace or the CMS.
  async function expectNoWorkspace(visitor: APIRequestContext, label: string) {
    const workspace = await visitor.get(`/workspace-preview/${slug}`)
    expect(await workspace.text(), label).not.toContain(marker)
    expect(await (await visitor.get(`/${slug}`)).text(), label).not.toContain(marker)
    const api = await visitor.get(`/api/pages?where[slug][equals]=${slug}&draft=true`)
    expect(await api.text(), label).not.toContain(marker)
    expect(
      (await visitor.get(`/api/preview?collection=pages&id=${pageDoc.id}`)).status(),
      label,
    ).toBe(401)
    expect(await (await visitor.get('/llms-full.txt')).text(), label).not.toContain(marker)
    expect(await (await visitor.get('/sitemap.xml')).text(), label).not.toContain(slug)
  }

  const [expires, epoch, signature] = token.split('.')
  const forged = [
    { label: 'no link', cookie: '' },
    { label: 'garbage', cookie: 'designos_preview_share=not-a-link' },
    {
      label: 'another signature',
      cookie: `designos_preview_share=${expires}.${epoch}.${'A'.repeat(43)}`,
    },
    {
      label: 'a later expiry on a real signature',
      cookie: `designos_preview_share=${Number(expires) + 86_400}.${epoch}.${signature}`,
    },
    {
      label: 'an earlier epoch',
      cookie: `designos_preview_share=${expires}.${Number(epoch) + 1}.${signature}`,
    },
  ]
  for (const { label, cookie } of forged) {
    const context = await browser.newContext({
      baseURL: base,
      extraHTTPHeaders: cookie ? { Cookie: cookie } : {},
    })
    try {
      await shutOut(context.request, label)
    } finally {
      await context.close()
    }
  }
  // A malformed link in the address is dropped from it and grants nothing.
  const malformed = await browser.newContext({ baseURL: base })
  try {
    const answer = await malformed.request.get(`/preview/${slug}?share=${expires}.${epoch}.forged`)
    expect(new URL(answer.url()).pathname).toBe('/preview-access')
    expect(new URL(answer.url()).search).not.toContain('forged')
    await shutOut(malformed.request, 'malformed link in the address')
  } finally {
    await malformed.close()
  }

  // A real share link opens Preview, its files, and nothing else.
  const guest = await browser.newContext({ baseURL: base })
  try {
    const landed = await guest.request.get(`/preview?share=${token}`)
    expect(new URL(landed.url()).search).toBe('')
    const previewPage = await guest.request.get(`/preview/${slug}`)
    expect(await previewPage.text()).toContain(marker)
    expect(previewPage.headers()['cache-control']).toContain('no-store')
    expect((await guest.request.get(file)).status()).toBe(200)
    await expectNoWorkspace(guest.request, 'valid share link')
  } finally {
    await guest.close()
    await page.request.delete(`/api/pages/${pageDoc.id}`, { headers })
    await page.request.delete(`/api/media/${media.id}`, { headers })
    await publishWorkspace(page)
  }
})
