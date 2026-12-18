import { describe, expect, it } from 'vitest'
import { contrastChecks, contrastRatio } from '../../src/design-system/contrast'
import { tokenDefaults } from '../../src/design-system/tokens'
import { auditSite } from '../../src/lib/site-audit'

describe('colour contrast', () => {
  it('matches the WCAG formula', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#ffffff', '#ffffff')).toBe(1)
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
    expect(contrastRatio('#ffffff', '#767676')).toBeCloseTo(4.54, 2)
  })
  it('passes for the default colours', () => {
    expect(contrastChecks(tokenDefaults).filter((c) => !c.pass)).toEqual([])
  })
  it('flags pale text and invalid values fall back to the defaults', () => {
    const checks = contrastChecks({ text: '#aaaaaa', accent: 'not a colour' })
    const text = checks.find((c) => c.fg === 'text' && c.bg === 'canvas')!
    expect(text.pass).toBe(false)
    expect(text.ratio).toBe(2.3)
    expect(checks.find((c) => c.fg === 'inverse')!.background).toBe(tokenDefaults.accent)
  })
  it('rounds down, so 4.49 never shows as passing 4.5', () => {
    const near = contrastChecks({ muted: '#777777' }).find(
      (c) => c.fg === 'muted' && c.bg === 'canvas',
    )!
    expect(near.ratio).toBe(4.4)
    expect(near.pass).toBe(false)
  })
  it('Site health warns about low-contrast theme colours, linking to Theme', () => {
    const audit = (theme?: Record<string, unknown>) =>
      auditSite({
        documents: { pages: [], services: [], 'case-studies': [], posts: [] },
        navigation: {},
        settings: { companyName: 'Acme' },
        searchProfile: { allowSearchCrawlers: true },
        theme,
        media: [],
        redirects: [],
      }).findings.filter((f) => f.target === 'Theme')
    expect(audit(tokenDefaults)).toEqual([])
    expect(audit()).toEqual([])
    const [finding] = audit({ ...tokenDefaults, inverse: '#555555' })
    expect(finding).toMatchObject({ level: 'warning', admin: '/admin/globals/theme' })
    expect(finding.message).toMatch(/^Button text: contrast 1\.\d:1 is below 4\.5:1/)
    // Dark colours are checked only when the site offers them.
    const dark = { ...tokenDefaults, dark: { text: '#333333' } }
    expect(audit(dark)).toEqual([])
    const darkFindings = audit({ ...dark, colorModes: 'light-dark' })
    expect(darkFindings.map((f) => f.message.split(':')[0])).toContain(
      'Text on the background (dark)',
    )
  })
})
