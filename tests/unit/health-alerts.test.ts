import { describe, expect, it } from 'vitest'
import { auditSite } from '../../src/lib/site-audit'
import {
  brokenOnLive,
  describeAlerts,
  healthAlerts,
  newAlerts,
  redirectSuggestion,
} from '../../src/lib/health-alerts'
import { nearestPoint, scoreChange, trendPath, trendPoints } from '../../src/lib/health-trend'
import type { PageReport } from '../../src/lib/audit/analyze'

const paths = [
  '/',
  '/about',
  '/services/brand-identity',
  '/services/packaging',
  '/blog/launch-notes',
]

describe('redirect suggestions', () => {
  it('picks the page with most words in common, preferring the same section', () => {
    expect(redirectSuggestion('/services/brand-identity-design', paths)).toBe(
      '/services/brand-identity',
    )
    expect(redirectSuggestion('/brand-identity', paths)).toBe('/services/brand-identity')
    expect(redirectSuggestion('/about-us', paths)).toBe('/about')
  })
  it('suggests nothing when nothing shares a word', () => {
    expect(redirectSuggestion('/careers', paths)).toBeNull()
    expect(redirectSuggestion('/', paths)).toBeNull()
  })
})

describe('Site health alerts', () => {
  const issues = {
    broken: [
      {
        path: '/services/brand-identity-design',
        from: 'Page: Home',
        admin: '/admin/collections/pages/1',
      },
      {
        path: '/services/brand-identity-design',
        from: 'Navigation: Brand',
        admin: '/admin/globals/navigation',
      },
      { path: '/old', from: 'Page: About', admin: '/admin/collections/pages/2' },
    ],
    unanswered: ['How much does a brand identity cost?'],
    missingAlt: 3,
    thin: [{ target: 'Page: About', admin: '/admin/collections/pages/2', words: 40 }],
    paths,
  }
  const alerts = healthAlerts({
    issues,
    dueFacts: [{ id: 7, statement: 'Founded in 2009', reviewAt: '2026-12-01T00:00:00.000Z' }],
    brokenOnLive: [{ path: '/blog/launch', status: 404, from: ['/blog'] }],
    redirected: ['/old'],
  })
  it('lists every kind with where to fix it', () => {
    expect(alerts.map((a) => a.key)).toEqual([
      'fact:7',
      'link:/services/brand-identity-design',
      'link:/old',
      'link:/blog/launch',
      'alt',
      'thin:/admin/collections/pages/2',
      'question:how much does a brand identity cost?',
    ])
    expect(alerts[0].href).toBe('/admin/collections/approved-facts/7')
    expect(alerts[0].detail).toContain('2026-12-01')
    expect(alerts[4].title).toBe('3 images have no description')
  })
  it('groups a broken path’s sources and suggests a redirect', () => {
    const link = alerts.find((a) => a.key === 'link:/services/brand-identity-design')!
    expect(link.detail).toContain('Page: Home, Navigation: Brand')
    expect(link.redirect).toEqual({
      from: '/services/brand-identity-design',
      to: '/services/brand-identity',
    })
    const live = alerts.find((a) => a.key === 'link:/blog/launch')!
    expect(live.title).toContain('HTTP 404 on Live')
    expect(live.redirect?.to).toBe('/blog/launch-notes')
  })
  it('doesn’t suggest a redirect for a path that already has one', () => {
    expect(alerts.find((a) => a.key === 'link:/old')!.redirect).toBeUndefined()
  })
  it('tells new alerts from the previous run', () => {
    expect(newAlerts(alerts, null)).toHaveLength(alerts.length)
    const fresh = newAlerts(alerts, alerts.slice(1))
    expect(fresh.map((a) => a.key)).toEqual(['fact:7'])
    expect(describeAlerts(alerts)).toBe(
      '1 fact due for review, 3 broken links, image descriptions missing, 1 thin page, 1 unanswered question',
    )
  })
})

describe('broken links on Live', () => {
  const page = (url: string, status: number, links: string[] = []) =>
    ({
      url,
      status,
      links: links.map((href) => ({ href, text: 'x', internal: true })),
    }) as unknown as PageReport
  it('lists 404 and 410 targets with the pages that link to them', () => {
    const origin = 'https://example.test'
    const found = brokenOnLive({
      origin,
      pages: [
        page(`${origin}/`, 200, [`${origin}/gone`, `${origin}/removed`, `${origin}/about`]),
        page(`${origin}/about`, 200, [`${origin}/gone`]),
        page(`${origin}/gone`, 404),
        page(`${origin}/removed`, 410),
      ],
    })
    expect(found).toEqual([
      { path: '/gone', status: 404, from: ['/', '/about'] },
      { path: '/removed', status: 410, from: ['/'] },
    ])
  })
})

describe('site audit issues for alerts', () => {
  it('reports broken internal links, thin records and every path', () => {
    const report = auditSite({
      documents: {
        pages: [
          {
            id: 1,
            title: 'Home',
            slug: 'home',
            summary: 'Short.',
          },
        ],
        services: [],
        'case-studies': [],
        posts: [],
      },
      navigation: { primary: [{ label: 'Old', url: '/old-page' }] },
      settings: {},
      searchProfile: {},
      media: [{ id: 1, alt: '' }],
      redirects: [],
    })
    expect(report.issues.broken).toEqual([
      { path: '/old-page', from: 'Navigation: Old', admin: '/admin/globals/navigation' },
    ])
    expect(report.issues.thin[0]).toMatchObject({ target: 'Page: Home' })
    expect(report.issues.missingAlt).toBe(1)
    expect(report.issues.paths).toEqual(['/'])
  })
})

describe('score trend', () => {
  it('places scores in the box, top is 100', () => {
    const points = trendPoints([100, 50, 0], 108, 58, 4)
    expect(points.map((p) => [p.x, p.y])).toEqual([
      [4, 4],
      [54, 29],
      [104, 54],
    ])
    expect(trendPath(points)).toBe('M4.0 4.0 L54.0 29.0 L104.0 54.0')
    expect(nearestPoint(points, 70)).toBe(1)
    expect(trendPoints([80], 100, 50)[0].x).toBe(50)
  })
  it('describes the change since the previous check', () => {
    expect(scoreChange([80])).toBeNull()
    expect(scoreChange([80, 84])).toEqual({ change: 4, text: 'Up 4 since the previous check' })
    expect(scoreChange([84, 81])?.text).toBe('Down 3 since the previous check')
    expect(scoreChange([84, 84])?.text).toBe('No change since the previous check')
  })
})
