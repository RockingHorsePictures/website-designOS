import { describe, expect, it } from 'vitest'
import { auditSite } from '../../src/lib/site-audit'
import { areaOf, fieldElementId, fixHref, fixTarget, pageScore } from '../../src/lib/page-score'
import type { Finding } from '../../src/lib/quality'

const f = (level: Finding['level'], field: string, message = 'x'): Finding => ({
  level,
  field,
  message,
})

describe('page score', () => {
  it('sorts each finding into search, answers or trust', () => {
    expect(areaOf(f('warning', 'seo.description'))).toBe('seo')
    expect(areaOf(f('warning', 'heroMedia'))).toBe('seo')
    expect(areaOf(f('recommendation', 'seo.questions'))).toBe('aeo')
    expect(areaOf(f('warning', 'composition', 'Section 2 (KeyAnswer): write the answer.'))).toBe(
      'aeo',
    )
    expect(
      areaOf(f('warning', 'composition', 'Section 3 (FAQ): every question needs an answer.')),
    ).toBe('aeo')
    expect(areaOf(f('warning', 'evidence'))).toBe('geo')
    expect(areaOf(f('warning', 'content', 'Prohibited claim found: “cheapest”.'))).toBe('geo')
    expect(areaOf(f('recommendation', 'content', 'Use “clients”, not “customers” (…).'))).toBe(
      'geo',
    )
    expect(areaOf(f('warning', 'content', 'Replace unresolved placeholder copy.'))).toBe('seo')
  })
  it('scores 100 with nothing found, and takes 25, 10 and 4 points per finding', () => {
    expect(pageScore([])).toEqual({ score: 100, areas: { seo: 100, aeo: 100, geo: 100 } })
    expect(
      pageScore([
        f('blocker', 'title'),
        f('warning', 'evidence'),
        f('recommendation', 'seo.questions'),
        f('recommendation', 'seo.description'),
      ]),
    ).toEqual({ score: 57, areas: { seo: 71, aeo: 96, geo: 90 } })
    expect(pageScore(Array.from({ length: 5 }, () => f('blocker', 'title'))).score).toBe(0)
  })
  it('knows where each finding is fixed', () => {
    expect(fixTarget('seo.description', 'pages')).toEqual({
      kind: 'field',
      path: 'seo.description',
    })
    expect(fixTarget('composition', 'pages')).toEqual({ kind: 'composer' })
    expect(fixTarget('composition', 'services')).toBe(null)
    expect(fixTarget('content', 'pages')).toBe(null)
    expect(fieldElementId('seo.questions')).toBe('field-seo__questions')
    expect(fixHref('/admin/collections/pages/7', 'seo.description', 'pages')).toBe(
      '/admin/collections/pages/7?fix=seo.description',
    )
    expect(fixHref('/admin/collections/pages/7', 'composition', 'pages')).toBe('/editor/7')
    expect(fixHref('/admin/collections/posts/3', 'content', 'posts')).toBe(
      '/admin/collections/posts/3',
    )
  })
})

describe('Site health page scores', () => {
  const doc = (id: number, title: string, summary: string) => ({
    id,
    title,
    slug: id === 1 ? 'home' : title.toLowerCase(),
    summary,
    composition: { root: { props: {} }, content: [] },
  })
  it('scores every record, lowest first, with links to each fix', () => {
    const report = auditSite({
      documents: {
        pages: [
          doc(1, 'Home', 'A home page summary that is long enough to be a good description.'),
          doc(2, 'About', ''),
        ],
        services: [],
        'case-studies': [],
        posts: [],
      },
      navigation: {},
      settings: { companyName: 'Acme' },
      searchProfile: {},
      media: [],
      redirects: [],
    })
    expect(report.pages.map((p) => p.target)).toEqual(['Page: About', 'Page: Home'])
    const about = report.pages[0]
    expect(about.admin).toBe('/admin/collections/pages/2')
    expect(about.score).toBeLessThan(report.pages[1].score)
    expect(about.counts.blocker).toBe(1)
    const summary = report.findings.find((x) => x.target === 'Page: About' && x.field === 'summary')
    expect(summary?.fix).toBe('/admin/collections/pages/2?fix=summary')
  })
})
