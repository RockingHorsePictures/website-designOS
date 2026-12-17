import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { login } from '../support/auth'
import { fixtureSite } from '../support/fixture-site'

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
  const site = await fixtureSite(page, 'visual')
  try {
    // As a visitor, with motion reduced so nothing is caught mid-animation.
    const context = await browser.newContext({ baseURL: origin, reducedMotion: 'reduce' })
    const visitor = await context.newPage()
    try {
      for (const [name, path] of Object.entries(site.paths)) {
        for (const width of widths) {
          await visitor.setViewportSize({ width, height: 900 })
          const response = await visitor.goto(path)
          expect(response?.status(), path).toBe(200)
          await settle(visitor)
          // A post's links to the next newer and older posts name whatever other posts exist.
          await visitor.addStyleTag({ content: '.post-pager { display: none !important; }' })
          // Soft, so one run reports (and saves) every image that changed, not only the first.
          await expect
            .soft(visitor, `${name} at ${width}px`)
            .toHaveScreenshot(`${name}-${width}.png`, {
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
    await site.remove()
  }
})
