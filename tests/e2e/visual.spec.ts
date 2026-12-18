import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { contractFixture } from '../../src/editor/registry/fixture'
import { login } from './auth'
import { publishWorkspace } from './helpers'

// Visual regression: the contract fixture page (every section and variant) and one record of each
// template (service, case study, post, team member), as a visitor sees them on Live, at phone,
// tablet and desktop widths. Each is compared with the reviewed screenshot in
// tests/e2e/visual.spec.ts-snapshots/. The test makes its own records with fixed words and slugs,
// and the fixture's lists show only those records, so the pictures don't change with the demo
// content or with what other tests leave behind. Dates and third-party frames are masked.
//
// The reviewed screenshots are made on Linux, where CI runs the browser tests (fonts and
// anti-aliasing differ between systems), so the test runs only there. After an intended visual
// change, CI's failed run uploads the new screenshots with its test evidence: look at them, then
// commit them in place of the old ones (or, on Linux, run this file with --update-snapshots).
test.skip(process.platform !== 'linux', 'Reviewed screenshots are made on Linux, where CI runs.')
// Design OS's screenshots show its own look and never reach a site, which makes its own once its
// design is in place: on Linux, run this file with --update-snapshots, look at them and commit.
const reviewed = path.resolve('tests/e2e/visual.spec.ts-snapshots')
test.skip(
  !existsSync(reviewed) || !readdirSync(reviewed).some((name) => name.endsWith('.png')),
  'No reviewed screenshots yet: run this file with --update-snapshots on Linux, then review them.',
)

const widths = [390, 768, 1440]

// Load every lazy image, then wait for it, so a full-page screenshot shows the whole page.
async function settle(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
      window.scrollTo(0, y)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    window.scrollTo(0, 0)
    await document.fonts.ready
  })
  await page.waitForFunction(() => [...document.images].every((image) => image.complete))
  // Each form's challenge box (Cloudflare Turnstile, with CI's test key) appears once its script
  // has loaded, after the form comes near the screen. Without waiting for every one, the page's
  // height would depend on timing.
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.querySelectorAll('.form-challenge')].every(
            (box) => box.getBoundingClientRect().height > 0,
          ),
        ),
      { message: 'every form shows its own challenge box' },
    )
    .toBe(true)
}

test('the fixture page and each record template look as reviewed at three widths', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000)
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin }
  const made: string[] = []
  const api = async (path: string) => (await page.request.get(path)).json()
  // A record with fixed content; one left by a run that stopped early is replaced.
  const fresh = async (collection: string, key: string, data: Record<string, unknown>) => {
    const old = await api(
      `/api/${collection}?where[${key}][equals]=${encodeURIComponent(String(data[key]))}&depth=0`,
    )
    for (const doc of old.docs ?? [])
      await page.request.delete(`/api/${collection}/${doc.id}`, { headers })
    const response = await page.request.post(`/api/${collection}`, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    const doc = (await response.json()).doc as { id: number }
    made.unshift(`/api/${collection}/${doc.id}`)
    return doc.id
  }

  const old = await api('/api/media?where[alt][equals]=Visual%20fixture%20image&depth=0')
  for (const doc of old.docs ?? []) await page.request.delete(`/api/media/${doc.id}`, { headers })
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: 'visual-fixture.png',
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 1600, height: 900, channels: 3, background: '#4a6b8a' },
        })
          .png()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt: 'Visual fixture image' }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const image = (await uploaded.json()).doc.id as number

  try {
    const summary = 'A record with fixed words, so its picture stays the same between runs.'
    const client = await fresh('clients', 'name', { name: 'Visual client' })
    const service = await fresh('services', 'slug', {
      title: 'Visual service',
      slug: 'visual-service',
      summary,
      _status: 'published',
    })
    const project = await fresh('case-studies', 'slug', {
      title: 'Visual project',
      slug: 'visual-project',
      summary,
      client,
      services: [service],
      _status: 'published',
    })
    const person = await fresh('team-members', 'slug', {
      name: 'Visual person',
      slug: 'visual-person',
      role: 'Example role',
      bio: summary,
      active: true,
    })
    const category = await fresh('categories', 'slug', {
      title: 'Visual news',
      slug: 'visual-news',
      description: 'A category for the visual test.',
    })
    const post = await fresh('posts', 'slug', {
      title: 'Visual post',
      slug: 'visual-post',
      summary,
      categories: [category],
      _status: 'published',
    })
    const form = await fresh('forms', 'title', {
      title: 'Visual fixture form',
      fields: [
        { label: 'Name', name: 'name', type: 'text', required: true, width: 'full' },
        { label: 'Email', name: 'email', type: 'email', required: true, width: 'full' },
      ],
    })
    const block = await fresh('blocks', 'title', {
      title: 'Visual fixture block',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Intro',
            props: {
              id: 'block-intro',
              heading: 'Reusable block',
              body: 'Shown on many pages.',
              style: 'plain',
            },
          },
        ],
      },
    })
    const fact = await fresh('approved-facts', 'statement', {
      statement: 'A sample fact that can be cited.',
      category: 'other',
      sourceNote: 'Internal note',
      verification: 'verified',
      citable: true,
      publicSource: {
        title: 'A sample report',
        publisher: 'A Publisher',
        url: 'https://example.com',
      },
    })
    // The fixture, with each list showing only the records made here.
    const composition = contractFixture({ image, form, block, fact })
    const chosen: Record<string, [string, number[]]> = {
      Logos: ['clientIds', [client]],
      Services: ['serviceIds', [service]],
      Team: ['memberIds', [person]],
      SelectedProjects: ['projectIds', [project]],
      Posts: ['postIds', [post]],
    }
    for (const section of composition.content) {
      const list = chosen[section.type]
      if (list) Object.assign(section.props, { mode: 'manual', [list[0]]: list[1] })
    }
    await fresh('pages', 'slug', {
      title: 'Visual fixture',
      slug: 'visual-fixture',
      summary: 'Every section, for visual regression tests.',
      _status: 'published',
      composition,
    })
    await publishWorkspace(page)

    // As a visitor, with motion reduced so nothing is caught mid-animation.
    const context = await browser.newContext({ baseURL: origin, reducedMotion: 'reduce' })
    const visitor = await context.newPage()
    try {
      for (const [name, path] of [
        ['fixture', '/visual-fixture'],
        ['service', '/services/visual-service'],
        ['case-study', '/case-studies/visual-project'],
        ['post', '/blog/visual-post'],
        ['team-member', '/team/visual-person'],
      ]) {
        for (const width of widths) {
          await visitor.setViewportSize({ width, height: 900 })
          const response = await visitor.goto(path)
          expect(response?.status(), path).toBe(200)
          await settle(visitor)
          // A post's links to the next newer and older posts name whatever other posts exist.
          await visitor.addStyleTag({ content: '.post-pager { display: none !important; }' })
          await expect(visitor, `${name} at ${width}px`).toHaveScreenshot(`${name}-${width}.png`, {
            fullPage: true,
            animations: 'disabled',
            caret: 'hide',
            mask: [visitor.locator('time'), visitor.locator('iframe')],
            // A count, not a share: 1% of a long page would hide a missing section.
            maxDiffPixels: 100,
          })
        }
      }
    } finally {
      await context.close()
    }
  } finally {
    // The image goes once no release in use shows it.
    for (const path of made) await page.request.delete(path, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${image}`, { headers })
  }
})
