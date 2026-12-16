import { describe, expect, it } from 'vitest'
import { linkTarget, menuOf, navigationLinks, type MenuItem } from '../../src/lib/navigation'
import { auditSite } from '../../src/lib/site-audit'

const dropdown: MenuItem = {
  label: 'Services',
  menu: 'dropdown',
  url: '/services',
  links: [{ label: 'Branding', url: '/services/branding' }],
  // Kept from when it was a mega menu: stored but not shown.
  columns: [{ title: 'Old', links: [{ label: 'Hidden', url: '/hidden' }] }],
}
const mega: MenuItem = {
  label: 'Work',
  menu: 'mega',
  columns: [
    { title: 'By sector', url: '/work', links: [{ label: 'Retail', url: '/work/retail' }] },
  ],
}

describe('navigation menus', () => {
  it('show the links of the chosen kind of menu only', () => {
    expect(menuOf(dropdown).kind).toBe('dropdown')
    expect(menuOf({ label: 'Home', url: '/', menu: null }).kind).toBe('link')
    expect(
      navigationLinks({
        primary: [{ label: 'Home', url: '/' }, dropdown, mega],
        footer: [{ label: 'Privacy', url: '/privacy' }],
      }),
    ).toEqual([
      { name: 'Home', url: '/' },
      { name: 'Services', url: '/services' },
      { name: 'Services › Branding', url: '/services/branding' },
      { name: 'Work › By sector', url: '/work' },
      { name: 'Work › By sector › Retail', url: '/work/retail' },
      { name: 'Privacy', url: '/privacy' },
    ])
  })
  it('open a link in a new tab only when asked, without giving the page access', () => {
    expect(linkTarget({ newTab: true })).toEqual({ target: '_blank', rel: 'noopener noreferrer' })
    expect(linkTarget({ newTab: false })).toEqual({})
  })
  it('let the site audit find a broken link inside a menu', () => {
    const report = auditSite({
      documents: { pages: [], services: [], 'case-studies': [], posts: [] },
      navigation: { primary: [mega] },
      settings: { companyName: 'Acme' },
      searchProfile: { allowSearchCrawlers: true },
      media: [],
      redirects: [],
    })
    const targets = report.findings.map((f) => f.target)
    expect(targets).toContain('Navigation: Work › By sector › Retail')
    expect(targets).not.toContain('Navigation: Services › Old › Hidden')
  })
})
