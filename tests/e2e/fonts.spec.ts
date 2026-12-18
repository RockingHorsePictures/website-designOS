import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

const themeKeys = ['bodyFont', 'headingFont', 'bodyFontFiles', 'headingFontFiles', 'bodyWeight']
const inter = 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'

// Saves the theme's typography, runs the test and puts it back (and on Live).
async function withTheme(page: Page, data: Record<string, unknown>, run: () => Promise<void>) {
  const headers = { Origin: new URL(page.url()).origin }
  const original = await (await page.request.get('/api/globals/theme?depth=0')).json()
  const saved = await page.request.post('/api/globals/theme', { headers, data })
  expect(saved.ok(), await saved.text()).toBe(true)
  try {
    await publishWorkspace(page)
    await run()
  } finally {
    await page.request.post('/api/globals/theme', {
      headers,
      data: Object.fromEntries(themeKeys.map((key) => [key, original[key]])),
    })
    await publishWorkspace(page)
  }
}

const fontPreloads = (html: string) =>
  [...html.matchAll(/<link rel="preload"[^>]*as="font"[^>]*>/g)].map(
    (m) => m[0].match(/href="([^"]+)"/)![1],
  )

test('Live loads only the theme’s bundled families, preloaded, with matched fallbacks', async ({
  page,
  browser,
}) => {
  await login(page)
  await withTheme(
    page,
    { bodyFont: 'inter', headingFont: 'lora', bodyFontFiles: [], headingFontFiles: [] },
    async () => {
      const visitor = await browser.newPage()
      try {
        const response = await visitor.goto('/')
        const html = await response!.text()
        const preloads = fontPreloads(html)
        expect(preloads).toEqual([
          expect.stringMatching(/^\/_fonts\/inter-[\d.]+\/inter-latin-wght-normal\.woff2$/),
          expect.stringMatching(/^\/_fonts\/lora-[\d.]+\/lora-latin-wght-normal\.woff2$/),
        ])
        expect(html).toContain('font-family:"Inter Variable Fallback";src:local("Arial")')
        expect(html).toContain('font-family:"Lora Variable Fallback";src:local("Times New Roman")')
        expect(html).not.toContain('Source Sans 3 Variable')
        await expect(visitor.locator('body')).toHaveCSS('font-family', /Inter Variable Fallback/)
        // The files load under the page's security policy.
        expect(
          await visitor.evaluate(
            async () => (await document.fonts.load('400 16px "Inter Variable"')).length,
          ),
        ).toBeGreaterThan(0)
        const file = await visitor.request.get(preloads[0])
        expect(file.status()).toBe(200)
        expect(file.headers()['content-type']).toBe('font/woff2')
        expect(file.headers()['cache-control']).toContain('immutable')
        expect(Buffer.from(await file.body()).equals(readFileSync(inter))).toBe(true)
      } finally {
        await visitor.close()
      }
    },
  )
})

test('an uploaded font is measured on the server and served as its release holds it', async ({
  page,
  browser,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const name = `Font test ${Date.now()}`
  const created = await page.request.post('/api/fonts', {
    headers,
    multipart: {
      // Figures a client sends are ignored.
      _payload: JSON.stringify({
        name,
        weightFrom: 100,
        weightTo: 900,
        style: 'normal',
        metrics: { font: 'Arial', sizeAdjust: 1, ascent: 1, descent: 1, lineGap: 1 },
      }),
      file: {
        name: `font-test-${Date.now()}.woff2`,
        mimeType: 'font/woff2',
        buffer: readFileSync(inter),
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const font = (await created.json()).doc
  try {
    expect(font.metrics).toMatchObject({ font: 'Arial' })
    expect(font.metrics.sizeAdjust).toBeGreaterThan(100)
    await withTheme(
      page,
      {
        bodyFont: 'custom',
        bodyFontFiles: [font.id],
        headingFont: 'system-sans',
        bodyWeight: '400',
      },
      async () => {
        const visitor = await browser.newPage()
        try {
          const html = await (await visitor.goto('/'))!.text()
          const [href, ...others] = fontPreloads(html)
          expect(others).toEqual([])
          // The address the release pins: /api/release-files/<release>/fonts/<name>.
          const [release, ...rest] = href.replace('/api/release-files/', '').split('/fonts/')
          expect(release).toMatch(/^\d+$/)
          expect(rest).toEqual([font.filename])
          expect(html).toContain(`src:url("${href}")`)
          expect(html).toContain(
            `font-family:"DesignOS-body Fallback";src:local("Arial");size-adjust:${font.metrics.sizeAdjust}%`,
          )
          expect(
            await visitor.evaluate(
              async () => (await document.fonts.load('400 16px "DesignOS-body"')).length,
            ),
          ).toBeGreaterThan(0)
          const file = await visitor.request.get(href)
          expect(file.status()).toBe(200)
          expect(file.headers()['cache-control']).toContain('s-maxage=31536000')
          expect(Buffer.from(await file.body()).equals(readFileSync(inter))).toBe(true)
        } finally {
          await visitor.close()
        }
      },
    )
    // A font uploaded before this is measured the next time it is saved.
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
    await db.connect()
    try {
      await db.query('UPDATE fonts SET metrics = NULL WHERE id = $1', [font.id])
    } finally {
      await db.end()
    }
    const resaved = await page.request.patch(`/api/fonts/${font.id}`, {
      headers,
      data: { name: `${name} (saved)` },
    })
    expect(resaved.ok(), await resaved.text()).toBe(true)
    expect((await resaved.json()).doc.metrics).toEqual(font.metrics)
  } finally {
    await page.request.delete(`/api/fonts/${font.id}`, { headers })
  }
})
