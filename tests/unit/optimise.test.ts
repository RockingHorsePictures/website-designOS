import { describe, expect, it } from 'vitest'
import {
  asksQuestion,
  optimiseName,
  optimiseRationale,
  planCounts,
  planOptimise,
  stillWanted,
} from '../../src/lib/optimise'
import type { SiteAuditInput } from '../../src/lib/site-audit'

const description = 'A'.repeat(130)
const input = (overrides: Partial<SiteAuditInput> = {}): SiteAuditInput => ({
  documents: {
    pages: [
      {
        id: 1,
        title: 'Brand identity studio for growing companies',
        slug: 'home',
        seo: { description },
      },
      { id: 2, title: 'About', slug: 'about', summary: 'Short.' },
      { id: 3, title: 'Hidden', slug: 'hidden', seo: { noindex: true } },
      { id: 4, title: 'Template', slug: 'template', isTemplate: true },
    ],
    services: [
      {
        id: 10,
        title: 'Logo design for small businesses',
        summary: description.replace(/A/g, 'B'),
        related: [11],
      },
      { id: 11, title: 'Brand guidelines for growing teams', summary: description, related: [] },
    ],
    'case-studies': [],
    posts: [
      {
        id: 20,
        title: 'A long post title that keeps going well past what results show',
        demo: true,
      },
    ],
  },
  navigation: { primary: [], secondary: [], footer: [] } as never,
  settings: {},
  searchProfile: { customerQuestions: 'How much does a brand identity cost?' },
  media: [
    { id: 100, alt: '', filename: 'logo.png' },
    { id: 101, alt: 'A logo', filename: 'ok.png' },
    { id: 102, alt: '', decorative: true, filename: 'line.png' },
  ],
  redirects: [],
  ...overrides,
})

describe('Optimise plan', () => {
  const plan = planOptimise(input())
  it('describes images without a description, not decorative ones', () => {
    expect(plan.filter((t) => t.kind === 'alt').map((t) => t.id)).toEqual([100])
  })
  it('fixes short, long and duplicated search descriptions on indexable records only', () => {
    const fixes = plan.filter((t) => t.kind === 'description')
    expect(fixes.map((t) => t.id).sort()).toEqual([1, 11, 2])
    expect(fixes.find((t) => t.id === 2)?.why).toMatch(/short \(6 characters\)/)
    expect(fixes.find((t) => t.id === 1)?.why).toMatch(/same search description/)
  })
  it('fixes short or long search titles', () => {
    const fixes = plan.filter((t) => t.kind === 'title')
    expect(fixes.map((t) => t.id)).toEqual([2])
  })
  it('gives each unanswered question to the page closest to it, without suggesting for others', () => {
    const faq = plan.filter((t) => t.kind === 'faq')
    expect(faq).toHaveLength(1)
    expect(faq[0]).toMatchObject({ collection: 'pages', id: 1 })
    expect(faq[0].questions).toEqual(['How much does a brand identity cost?'])
  })
  it('adds related links only to records with none, and never to pages', () => {
    expect(plan.filter((t) => t.kind === 'links').map((t) => t.id)).toEqual([11])
  })
  it('orders fixes most useful first and counts them', () => {
    expect([...new Set(plan.map((t) => t.kind))]).toEqual([
      'alt',
      'description',
      'title',
      'faq',
      'links',
    ])
    expect(planCounts(plan)).toEqual({ alt: 1, description: 3, title: 1, faq: 1, links: 1 })
  })
  it('skips demo, template, hidden and excluded records', () => {
    const ids = plan.filter((t) => t.collection !== 'media').map((t) => t.id)
    for (const id of [3, 4, 20]) expect(ids).not.toContain(id)
  })
})

describe('Optimise checks', () => {
  it('matches suggested FAQ questions to the questions clients ask', () => {
    const wanted = ['How much does a brand identity cost?']
    expect(asksQuestion('What does a brand identity cost?', wanted)).toBe(true)
    expect(asksQuestion('How long does a website take?', wanted)).toBe(false)
  })
  it('skips a fix a person has made since the run was planned', () => {
    const title = {
      kind: 'title' as const,
      collection: 'pages' as const,
      id: 2,
      title: 'About',
      why: 'The search title is short (5 characters)',
    }
    expect(stillWanted(title, { title: 'About' }).wanted).toBe(true)
    expect(
      stillWanted(title, { title: 'About', seo: { title: 'About our brand identity studio' } })
        .wanted,
    ).toBe(false)
    const links = {
      kind: 'links' as const,
      collection: 'services' as const,
      id: 11,
      title: 'x',
      why: 'none',
    }
    expect(stillWanted(links, { related: [] }).wanted).toBe(true)
    expect(stillWanted(links, { caseStudies: [3] }).wanted).toBe(false)
    const alt = {
      kind: 'alt' as const,
      collection: 'media' as const,
      id: 100,
      title: 'x',
      why: 'none',
    }
    expect(stillWanted(alt, { alt: 'Described' }).wanted).toBe(false)
  })
  it('drops FAQ questions the page now answers', () => {
    const faq = {
      kind: 'faq' as const,
      collection: 'pages' as const,
      id: 1,
      title: 'Home',
      why: 'x',
      questions: ['How much does a brand identity cost?', 'How long does a website take?'],
    }
    const answered = {
      title: 'Home',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'FAQ',
            props: {
              id: 'f',
              items: [{ question: 'How much does a brand identity cost?', answer: 'From £5,000.' }],
            },
          },
        ],
      },
    }
    expect(stillWanted(faq, answered).questions).toEqual(['How long does a website take?'])
  })
  it('names the batch and explains each change', () => {
    expect(optimiseName(new Date('2026-12-17T10:00:00Z'), 'batch')).toBe('Optimise, 17 Dec 2026')
    expect(optimiseName(new Date('2026-12-17T10:00:00Z'), 'all')).toBe(
      'Optimise, 17 Dec 2026 (everything)',
    )
    expect(
      optimiseRationale(
        { kind: 'faq', why: 'No page answers a question clients ask' },
        'Sam',
        'Clients ask it',
        [4],
      ),
    ).toBe(
      'Optimise, started by Sam: No page answers a question clients ask. Wrote the FAQ answer. Clients ask it. Facts: #4.',
    )
  })
})
