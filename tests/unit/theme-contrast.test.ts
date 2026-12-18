import { describe, expect, it } from 'vitest'
import { analyzePage, analyzeSite } from '../../src/lib/audit/analyze'
import { pageTheme, themeContrastProblems } from '../../src/lib/audit/theme-contrast'
import { themeCSS } from '../../src/design-system/tokens'

const origin = 'https://acme.test'
const page = (path: string, css: string) =>
  analyzePage({
    url: `${origin}${path}`,
    status: 200,
    origin,
    html: `<!doctype html><html lang="en"><head><title>Acme</title><style>${css}</style></head><body><main><h1>Acme</h1></main></body></html>`,
  })
const site = (pages: ReturnType<typeof page>[]) =>
  analyzeSite({
    origin,
    pages,
    robotsText: null,
    sitemapURLs: null,
    llmsTxt: null,
    production: false,
  })
const contrast = (report: ReturnType<typeof site>) =>
  report.issues.filter((i) => i.message.startsWith('Theme colours')).map((i) => i.message)

describe('theme contrast in the crawler', () => {
  it('reads light and dark colours from the theme stylesheet the site renders', () => {
    const css = themeCSS({
      text: '#111111',
      canvas: '#ffffff',
      colorModes: 'light-dark',
      dark: { text: '#eeeeee', canvas: '#101010' },
    } as never)
    const theme = pageTheme(css)!
    expect(theme.light).toMatchObject({ text: '#111111', canvas: '#ffffff' })
    expect(theme.dark).toMatchObject({ text: '#eeeeee', canvas: '#101010' })
  })

  it('passes the default theme', () => {
    expect(themeContrastProblems(pageTheme(themeCSS(null))!)).toEqual([])
    expect(contrast(site([page('/', themeCSS(null))]))).toEqual([])
  })

  it('reports each failing pair once for the whole site, with the colours', () => {
    const css = themeCSS({ muted: '#bbbbbb', canvas: '#ffffff' } as never)
    const problems = contrast(site([page('/', css), page('/about', css)]))
    expect(problems).toContain(
      'Theme colours: Secondary text on the background has contrast 1.9:1 (#bbbbbb on #ffffff), below the 4.5:1 WCAG AA needs.',
    )
    expect(new Set(problems).size).toBe(problems.length)
    const report = site([page('/', css)])
    expect(report.issues.find((i) => i.message.startsWith('Theme colours'))).toMatchObject({
      level: 'warning',
      area: 'accessibility',
    })
  })

  it('checks dark mode separately', () => {
    const css =
      ':root{--color-text:#111111;--color-canvas:#ffffff}' +
      '@media (prefers-color-scheme:dark){:root:not([data-color-mode=light]){--color-text:#333333;--color-canvas:#202020}}'
    const problems = themeContrastProblems(pageTheme(css)!)
    expect(
      problems.some((p) => p.startsWith('Theme colours (dark mode): Text on the background')),
    ).toBe(true)
    expect(problems.some((p) => p.startsWith('Theme colours: Text on the background'))).toBe(false)
  })

  it('ignores pages without theme colours', () => {
    expect(pageTheme('body{color:red} .x{--color-text:#000000}')).toBeNull()
    expect(contrast(site([page('/', 'body{color:#999}')]))).toEqual([])
  })
})
