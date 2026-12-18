import { test, expect } from '@playwright/test'
import { login } from './auth'
import { publishWorkspace } from './helpers'

// Entrance animations (MotionObserver in src/components/site/SiteChrome.tsx): what is on screen as
// the page appears stays as it is; only sections further down animate in.
test('sections on screen never fade out and back in; those below animate in', async ({
  page,
  browser,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const text = (id: string, heading: string, motion: string, body = 'A short paragraph.') => ({
    type: 'Text',
    props: { id, heading, body, width: 'narrow', motion, anchor: id },
  })
  const filler = Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of filler text.`).join(
    '\n\n',
  )
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Motion ${stamp}`,
      slug: `motion-${stamp}`,
      summary: 'Motion check.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [
          text('opening', 'Opening', 'rise'),
          text('second', 'Second', 'rise'),
          text('filler', 'Filler', 'none', filler),
          text('last', 'Last', 'fade'),
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await publishWorkspace(page)
    const html = await (await page.request.get(`/motion-${stamp}`)).text()
    // The opening section is never animated.
    expect(html).toMatch(/<div class="section-anchor" id="opening">/)
    expect(html).toMatch(/<div class="motion section-anchor" data-motion="rise" id="second">/)

    // Where the second section starts on a desktop screen.
    const probe = await browser.newPage()
    await probe.goto(`/motion-${stamp}`)
    const top = await probe.locator('#second').evaluate((el) => el.getBoundingClientRect().top)
    await probe.close()
    // A window showing only the top 20 pixels of it: it is on screen as the page appears.
    const visitor = await browser.newPage({
      viewport: { width: 1280, height: Math.round(top) + 20 },
    })
    try {
      // Record the second section on every frame from the first one: its opacity, and whether
      // animations were ready while it was not yet shown (it would start fading out).
      await visitor.addInitScript(() => {
        const seen: string[] = []
        Object.assign(window, { seen })
        const watch = () => {
          const el = document.getElementById('second')
          if (el) {
            const waiting =
              document.documentElement.classList.contains('motion-ready') &&
              !el.classList.contains('is-in')
            seen.push(`${getComputedStyle(el).opacity}${waiting ? ' waiting' : ''}`)
          }
          if (performance.now() < 5000) requestAnimationFrame(watch)
        }
        requestAnimationFrame(watch)
      })
      await visitor.goto(`/motion-${stamp}`)
      await expect(visitor.locator('html')).toHaveClass(/motion-ready/)
      const second = visitor.locator('#second')
      await expect(second).toHaveClass(/is-in/)
      await visitor.waitForTimeout(1000)
      const seen = await visitor.evaluate(() => (window as unknown as { seen: string[] }).seen)
      expect(seen.length).toBeGreaterThan(10)
      expect(new Set(seen)).toEqual(new Set(['1']))

      // Further down: waits hidden, then animates in when scrolled to.
      const last = visitor.locator('#last')
      await expect(last).toHaveCSS('opacity', '0')
      await last.scrollIntoViewIfNeeded()
      await expect(last).toHaveClass(/is-in/)
      await expect(last).toHaveCSS('opacity', '1')
    } finally {
      await visitor.close()
    }

    // With reduced motion nothing animates.
    const calm = await browser.newPage({ reducedMotion: 'reduce' })
    try {
      await calm.goto(`/motion-${stamp}`)
      await expect(calm.locator('#last')).toHaveClass(/is-in/)
      await expect(calm.locator('#last')).toHaveCSS('opacity', '1')
    } finally {
      await calm.close()
    }
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
