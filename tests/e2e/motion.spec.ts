import { test, expect } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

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

// "One part after another" numbers a section's parts and brings them in turn; "Rise with
// scrolling" is tied to the scroll position (animation-timeline: view()) where supported.
test('stagger and scroll-linked presets, and reduced motion', async ({ page, browser }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const text = (id: string, heading: string, motion: string, body = 'A short paragraph.') => ({
    type: 'Text',
    props: { id, heading, body, width: 'narrow', motion, anchor: id },
  })
  const filler = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1} of filler text.`).join(
    '\n\n',
  )
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Motion presets ${stamp}`,
      slug: `motion-presets-${stamp}`,
      summary: 'Motion presets check.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [
          text('opening', 'Opening', 'none', filler),
          text('steps', 'Steps', 'stagger', 'First.\n\nSecond.\n\nThird.'),
          text('more', 'More', 'none', filler),
          text('scrolled', 'Scrolled', 'scroll'),
          text('end', 'End', 'none', filler),
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await publishWorkspace(page)
    const visitor = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    try {
      await visitor.goto(`/motion-presets-${stamp}`)
      await expect(visitor.locator('html')).toHaveClass(/motion-ready/)
      // Stagger: the section stays, its parts wait hidden, numbered in order.
      const steps = visitor.locator('#steps')
      const parts = steps.locator('[data-motion-item]')
      expect(await parts.count()).toBeGreaterThan(1)
      await expect(steps).toHaveCSS('opacity', '1')
      await expect(parts.first()).toHaveCSS('opacity', '0')
      await expect(parts.nth(1)).toHaveCSS('transition-delay', /0\.09s/)
      await steps.scrollIntoViewIfNeeded()
      await expect(steps).toHaveClass(/is-in/)
      await expect(parts.last()).toHaveCSS('opacity', '1')

      // Scroll-linked: driven by the section's position on screen.
      const scrolled = visitor.locator('#scrolled')
      await expect(scrolled).toHaveCSS('animation-name', 'designos-scroll-in')
      await expect(scrolled).toHaveCSS('opacity', '0')
      await scrolled.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await expect(scrolled).toHaveCSS('opacity', '1')
    } finally {
      await visitor.close()
    }

    // Reduced motion: everything is simply there.
    const calm = await browser.newPage({ reducedMotion: 'reduce' })
    try {
      await calm.goto(`/motion-presets-${stamp}`)
      await expect(calm.locator('#steps [data-motion-item]').first()).toHaveCSS('opacity', '1')
      await expect(calm.locator('#scrolled')).toHaveCSS('animation-name', 'none')
      await expect(calm.locator('#scrolled')).toHaveCSS('opacity', '1')
    } finally {
      await calm.close()
    }
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
