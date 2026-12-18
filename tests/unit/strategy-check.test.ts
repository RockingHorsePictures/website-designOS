import { describe, expect, it } from 'vitest'
import { auditContent, type Finding } from '../../src/lib/quality'
import { auditSite } from '../../src/lib/site-audit'
import {
  answers,
  pageText,
  preferredTerms,
  strategyLines,
  usesPhrase,
} from '../../src/lib/strategy-check'

// The page check uses Search Strategy and the page's own search fields.
const faq = (question: string, answer: string) => ({
  type: 'FAQ',
  props: { id: 'f', heading: 'Questions', items: [{ question, answer }] },
})
const text = (heading: string, body: string) => ({
  type: 'Text',
  props: { id: 't', heading, body, width: 'narrow' },
})
const cta = {
  type: 'CallToAction',
  props: { id: 'c', heading: 'Talk to us', body: '', label: 'Book', href: '/contact' },
}
const doc = (content: unknown[], seo: Record<string, unknown> = {}) => ({
  title: 'Bookkeeping',
  slug: 'bookkeeping',
  summary: 'Monthly bookkeeping for small firms in Leeds.',
  composition: { root: { props: {} }, content },
  seo,
})
const about = (findings: Finding[], field: string) =>
  findings.filter((f) => f.field === field).map((f) => f.message)

describe('strategy lines and phrases', () => {
  it('reads one entry per line without list markers', () => {
    expect(strategyLines('- cheapest\n\n2. guaranteed results\n• #1 in Leeds')).toEqual([
      'cheapest',
      'guaranteed results',
      '#1 in Leeds',
    ])
  })
  it('matches whole words and phrases, in any case or accents', () => {
    expect(usesPhrase('We are the CHEAPEST in town', 'cheapest')).toBe(true)
    expect(usesPhrase('Results are guaranteed\nresults', '“guaranteed results”')).toBe(true)
    expect(usesPhrase('Café prices', 'cafe')).toBe(true)
    expect(usesPhrase('the bestseller list', 'best')).toBe(false)
    expect(usesPhrase('anything', '')).toBe(false)
  })
  it('reads the words to avoid from "Words to use"', () => {
    expect(
      preferredTerms(
        'clients, not customers\nteam (not staff or employees)\nuse “Leeds” instead of Leeds city\nplain English',
      ),
    ).toEqual([
      { use: 'clients', avoid: ['customers'] },
      { use: 'team', avoid: ['staff', 'employees'] },
      { use: 'Leeds', avoid: ['Leeds city'] },
    ])
  })
})

describe('the page check', () => {
  it('finds a prohibited claim in the title, summary or any section', () => {
    const findings = auditContent(doc([text('Why us', 'Guaranteed results, every month.')]), {
      strategy: { prohibitedClaims: 'cheapest\nguaranteed results' },
    })
    expect(about(findings, 'content')).toEqual([
      'Prohibited claim found: “guaranteed results”. Search Strategy lists it under Claims never to make.',
    ])
    expect(findings.find((f) => f.message.startsWith('Prohibited'))?.level).toBe('warning')
  })
  it('suggests the approved word', () => {
    const findings = auditContent(doc([text('Our customers', 'Customers say…')]), {
      strategy: { approvedTerminology: 'clients, not customers' },
    })
    expect(about(findings, 'content')).toEqual([
      'Use “clients”, not “customers” (Search Strategy → Words to use).',
    ])
  })
  it('reports a question this page should answer but does not', () => {
    const findings = auditContent(
      doc([text('Prices', 'From £90 a month.')], {
        questions: [{ question: 'Do you work with sole traders?' }],
      }),
    )
    expect(about(findings, 'seo.questions')).toEqual([
      'Question “Do you work with sole traders?” is not answered on this page. Answer it in a Key answer or Questions and answers section.',
    ])
  })
  it('accepts a question the page asks, and nudges one it only covers', () => {
    const asked = auditContent(
      doc([faq('How much does bookkeeping cost?', 'From £90 a month.')], {
        questions: [{ question: 'What does bookkeeping cost?' }],
      }),
    )
    expect(about(asked, 'seo.questions')).toEqual([])
    const covered = auditContent(
      doc([text('Prices', 'Bookkeeping cost starts at £90 a month.')], {
        questions: [{ question: 'What does bookkeeping cost?' }],
      }),
    )
    expect(about(covered, 'seo.questions')[0]).toMatch(/is covered but never asked/)
  })
  it('asks for an action when the page has a purpose', () => {
    const seo = { intent: 'book a call' }
    expect(about(auditContent(doc([text('Hi', 'Hello')], seo)), 'seo.intent')).toEqual([
      'This page should help visitors to “book a call”, but it has no call to action, form, contact section or button in its opening section (such as a Hero).',
    ])
    expect(about(auditContent(doc([cta], seo)), 'seo.intent')).toEqual([])
  })
  it('says nothing when no strategy or search fields are set', () => {
    const findings = auditContent(doc([text('Why us', 'The cheapest, guaranteed.')]))
    expect(about(findings, 'seo.questions')).toEqual([])
    expect(about(findings, 'seo.intent')).toEqual([])
    expect(findings.some((f) => f.message.startsWith('Prohibited'))).toBe(false)
  })
})

describe('Site health', () => {
  const site = (questions: string, docs: Record<string, unknown>[]) =>
    auditSite({
      documents: { pages: docs, services: [], 'case-studies': [], posts: [] },
      navigation: {},
      settings: { companyName: 'Acme' },
      searchProfile: { customerQuestions: questions },
      media: [],
      redirects: [],
    }).findings.filter((f) => f.target === 'Search Strategy')
  it('lists the questions clients ask that no indexable page answers', () => {
    const home = { ...doc([faq('How much does bookkeeping cost?', 'From £90.')]), slug: 'home' }
    const hidden = {
      ...doc([faq('Do you do payroll?', 'Yes.')]),
      slug: 'payroll',
      seo: { noindex: true },
    }
    const found = site(
      'How much does bookkeeping cost?\nDo you do payroll?\nCan you file VAT returns?',
      [home, hidden],
    )
    expect(found.map((f) => f.message)).toEqual([
      'No page answers 2 questions clients ask: “Do you do payroll?”, “Can you file VAT returns?”. Answer each in a Key answer or Questions and answers section.',
    ])
    expect(found[0].admin).toBe('/admin/globals/search-profile')
  })
  it('is quiet when every question is answered', () => {
    const home = { ...doc([faq('How much does bookkeeping cost?', 'From £90.')]), slug: 'home' }
    expect(site('How much does bookkeeping cost?', [home])).toEqual([])
  })
})

describe('matching a question to a page', () => {
  const page = pageText(doc([faq('How long does onboarding take?', 'About two weeks.')]))
  it('matches the asked question despite different wording', () => {
    expect(answers(page, 'How long is onboarding?')).toBe('asked')
  })
  it('does not match an unrelated question', () => {
    expect(answers(page, 'Do you offer payroll services?')).toBe(null)
  })
})
