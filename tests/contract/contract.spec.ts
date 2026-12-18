import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { login } from '../support/auth'
import { fixtureSite } from '../support/fixture-site'

// Contract tests: what every Design OS site keeps, whatever its design and content. They make
// their own records (tests/support/fixture-site.ts), so they pass on a real site as well as on the
// starter; the starter's own tests (tests/e2e) check its demo content and may be deleted.
//
// The contract fixture page (src/editor/registry/fixture.ts) shows every section with its
// variants. As a visitor sees it on Live, at phone and desktop widths:
// - every section is there, and nothing runs off the side of the screen;
// - with motion reduced, nothing animates, no video plays and every section is fully shown;
// - it passes axe's WCAG 2.2 AA checks;
// - the keyboard reaches everything in reading order, with focus always visible, and leaves the
//   page at the end.
const widths = [390, 1440]

type Stop = { order: number; name: string; shown: boolean; marked: boolean }

// Tabs through the page from the top, until focus leaves it.
async function tabThrough(page: Page) {
  const stops: Stop[] = []
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (let i = 0; i < 1000; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null
      if (!element || element === document.body) return null
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      const label = (element.getAttribute('aria-label') || element.textContent || '').trim()
      // Focus inside a frame or a closed shadow root (a video player, Cloudflare's spam check)
      // shows on the frame's own content, which the page can't see or style.
      const framed = element.tagName === 'IFRAME' || element.tabIndex < 0
      return {
        // Position in the document, so the order can be compared with the reading order.
        order: [...document.querySelectorAll('*')].indexOf(element),
        name: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${[...element.classList].map((c) => `.${c}`).join('')} "${label.slice(0, 40)}"`,
        shown:
          box.width > 0 &&
          box.height > 0 &&
          box.right > 0 &&
          box.left < window.innerWidth &&
          style.visibility !== 'hidden',
        marked:
          framed ||
          (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
          style.boxShadow !== 'none',
      }
    })
    if (!stop) return stops
    // A frame (a video, the spam check) keeps focus while Tab moves inside it.
    if (stops.at(-1)?.order === stop.order) continue
    if (stops.length && stop.order === stops[0].order) break
    stops.push(stop)
  }
  throw new Error(`Focus never left the page: ${stops.map((s) => s.name).join(' → ')}`)
}

test('every section renders, is accessible, works by keyboard and respects reduced motion', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(240_000)
  await login(page)
  const origin = new URL(page.url()).origin
  const site = await fixtureSite(page, 'contract')
  try {
    // Reduced motion first: every section is then fully shown, so axe sees all of it (a section
    // fading in would read as low contrast). Then the keyboard, with motion on.
    for (const reducedMotion of ['reduce', 'no-preference'] as const) {
      const context = await browser.newContext({ baseURL: origin, reducedMotion })
      const visitor = await context.newPage()
      try {
        for (const width of widths) {
          const at = `${width}px${reducedMotion === 'reduce' ? ', motion reduced' : ''}`
          await visitor.setViewportSize({ width, height: 900 })
          await visitor.goto(site.paths.fixture)
          // Every top-level section is on the page.
          for (const section of site.composition.content)
            await expect(
              visitor.locator(`#${section.props.anchor}`),
              `${section.type} (${section.props.anchor}) is shown at ${at}`,
            ).toHaveCount(1)
          // Nothing runs off the side of a phone.
          expect(
            await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
            `nothing runs off the side at ${at}`,
          ).toBe(true)

          if (reducedMotion === 'reduce') {
            // Down the page and back, so every section has arrived.
            await visitor.evaluate(async () => {
              for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
                window.scrollTo(0, y)
                await new Promise((resolve) => setTimeout(resolve, 30))
              }
              window.scrollTo(0, 0)
            })
            await visitor.waitForTimeout(500)
            const motion = await visitor.evaluate(
              (anchors) => {
                const named = (element: Element | null | undefined) =>
                  element
                    ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}.${[...element.classList].join('.')}`
                    : '?'
                return {
                  animating: document
                    .getAnimations()
                    .filter((animation) => animation.playState === 'running')
                    .map((animation) => named((animation.effect as KeyframeEffect | null)?.target)),
                  playing: [...document.querySelectorAll('video')]
                    .filter((video) => !video.paused)
                    .map(named),
                  faded: anchors.filter((anchor) => {
                    for (
                      let element = document.getElementById(anchor) as Element | null;
                      element;
                      element = element.parentElement
                    )
                      if (Number(getComputedStyle(element).opacity) < 1) return true
                    return false
                  }),
                }
              },
              site.composition.content.map((section) => String(section.props.anchor)),
            )
            expect(motion, `nothing moves with motion reduced at ${at}`).toEqual({
              animating: [],
              playing: [],
              faded: [],
            })
            const { violations } = await new AxeBuilder({ page: visitor })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
              .analyze()
            expect(
              violations.map(
                (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
              ),
              `WCAG 2.2 AA at ${at}`,
            ).toEqual([])
            await visitor.screenshot({
              path: testInfo.outputPath(`fixture-${width}.png`),
              fullPage: true,
            })
            continue
          }

          // The keyboard: no element jumps the queue, and every stop is in reading order,
          // on screen and visibly focused.
          expect(
            await visitor.locator('[tabindex]:not([tabindex="0"]):not([tabindex^="-"])').count(),
            'a positive tabindex changes the reading order',
          ).toBe(0)
          const stops = await tabThrough(visitor)
          expect(stops.length, `keyboard stops at ${at}`).toBeGreaterThan(20)
          const problems = stops.flatMap((stop, i) => [
            ...(i && stop.order < stops[i - 1].order
              ? [`${stop.name} comes after ${stops[i - 1].name} in the page`]
              : []),
            ...(stop.shown ? [] : [`${stop.name} is focused but not on screen`]),
            ...(stop.marked ? [] : [`${stop.name} shows no focus`]),
          ])
          expect(problems, `keyboard at ${at}`).toEqual([])
        }
      } finally {
        await context.close()
      }
    }
  } finally {
    await site.remove()
  }
})
