import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import builtinFonts from '../../src/design-system/builtin-fonts.json'
import { fontCatalog, fontCSS, fontPreloads } from '../../src/design-system/typography'
import { fallbackMetrics, validMetrics } from '../../src/lib/font-metrics'

const upload = (over: Record<string, unknown> = {}) => ({
  id: 1,
  filename: 'brand.woff2',
  weightFrom: 400,
  style: 'normal',
  ...over,
})
const metrics = { font: 'Arial', sizeAdjust: 104.5, ascent: 90, descent: 22, lineGap: 0 }

describe('theme fonts', () => {
  it('bundles every catalog family, from the installed package versions', () => {
    const bundled = Object.keys(fontCatalog).filter((key) => !key.startsWith('system-'))
    expect(Object.keys(builtinFonts).sort()).toEqual(bundled.sort())
    for (const [key, font] of Object.entries(builtinFonts)) {
      const pkg = JSON.parse(readFileSync(`node_modules/${font.package}/package.json`, 'utf8'))
      expect(font.directory).toBe(`${key}-${pkg.version}`)
      expect(font.faces.some((face) => face.file === font.preload)).toBe(true)
      expect(validMetrics(font.fallback)).toBe(true)
    }
  })

  it('writes rules only for the families the theme uses, each with a matched fallback', () => {
    const css = fontCSS({ bodyFont: 'inter', headingFont: 'inter' })
    expect(css).toContain('font-family:"Inter Variable";')
    expect(css).toContain('src:url("/_fonts/inter-')
    expect(css).toContain('unicode-range:')
    expect(css).toMatch(
      /font-family:"Inter Variable Fallback";src:local\("Arial"\);size-adjust:[\d.]+%;ascent-override:/,
    )
    expect(css).not.toMatch(/Lora|Source Sans/)
    // Each family once, however many roles use it.
    expect(css.match(/Inter Variable Fallback/g)).toHaveLength(1)
    expect(fontCSS({ bodyFont: 'system-sans', headingFont: 'system-serif' })).toBe('')
    const serif = fontCSS({ bodyFont: 'inter', headingFont: 'lora' })
    expect(serif).toContain('font-family:"Lora Variable Fallback";src:local("Times New Roman")')
  })

  it('uses the address a release pins for an uploaded font, and nothing else', () => {
    const pinned = fontCSS({
      bodyFont: 'custom',
      bodyFontFiles: [upload({ url: '/api/release-files/7/fonts/brand.woff2', metrics })],
    })
    expect(pinned).toContain('src:url("/api/release-files/7/fonts/brand.woff2")')
    expect(pinned).toContain(
      'font-family:"DesignOS-body Fallback";src:local("Arial");size-adjust:104.5%',
    )
    for (const url of [
      'https://elsewhere.example/brand.woff2',
      '/api/release-files/7/fonts/a");}body{display:none',
      "/api/fonts/file/a'b.woff2",
      '//elsewhere.example/brand.woff2',
    ]) {
      const css = fontCSS({ bodyFont: 'custom', bodyFontFiles: [upload({ url })] })
      expect(css).toContain('src:url("/api/fonts/file/brand.woff2")')
    }
  })

  it('ignores fallback figures that are not safe to write into CSS', () => {
    for (const bad of [
      { ...metrics, font: 'Comic Sans' },
      { ...metrics, sizeAdjust: '100%;}body{display:none' },
      { ...metrics, ascent: -1 },
      { ...metrics, sizeAdjust: 0 },
      null,
    ]) {
      expect(validMetrics(bad)).toBe(false)
      const css = fontCSS({ bodyFont: 'custom', bodyFontFiles: [upload({ metrics: bad })] })
      expect(css).not.toContain('Fallback')
    }
  })

  it('preloads the first file each role needs', () => {
    expect(fontPreloads({ bodyFont: 'inter', headingFont: 'lora' })).toEqual([
      { href: '/_fonts/inter-5.3.2/inter-latin-wght-normal.woff2', type: 'font/woff2' },
      {
        href: expect.stringMatching(/^\/_fonts\/lora-[\d.]+\/lora-latin-wght-normal\.woff2$/),
        type: 'font/woff2',
      },
    ])
    expect(fontPreloads({ bodyFont: 'inter', headingFont: 'inter' })).toHaveLength(1)
    expect(fontPreloads({})).toEqual([])
    // An uploaded family: the upright file covering the role's weight.
    const files = [
      upload({ id: 1, filename: 'r.woff2', weightFrom: 400 }),
      upload({ id: 2, filename: 'i.woff2', weightFrom: 700, style: 'italic' }),
      upload({ id: 3, filename: 'b.woff', weightFrom: 700 }),
    ]
    expect(
      fontPreloads({
        bodyFont: 'custom',
        bodyFontFiles: files,
        headingFont: 'custom',
        headingFontFiles: files,
        headingWeight: '700',
      }),
    ).toEqual([
      { href: '/api/fonts/file/r.woff2', type: 'font/woff2' },
      { href: '/api/fonts/file/b.woff', type: 'font/woff' },
    ])
  })

  it('measures fallback figures from a font file', () => {
    const inter = readFileSync(
      'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
    )
    const measured = fallbackMetrics(inter)
    expect(measured).toMatchObject({ font: 'Arial' })
    expect(measured!.sizeAdjust).toBeGreaterThan(100)
    expect(measured!.sizeAdjust).toBeLessThan(115)
    expect(fallbackMetrics(inter, true)).toMatchObject({ font: 'Times New Roman' })
    expect(fallbackMetrics(Buffer.from('wOF2 not really a font'))).toBeNull()
  })
})
