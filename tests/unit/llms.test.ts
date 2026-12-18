import { describe, expect, it } from 'vitest'
import { llmsFull, llmsIndex, pageQuestions, type LlmsSite } from '../../src/lib/llms'
import { siteRoute } from '../../src/proxy'

// llms.txt (a map) and llms-full.txt (the substance), per https://llmstxt.org.
const site: LlmsSite = {
  name: 'Acme Audits',
  description: 'Accessibility audits\nfor public services.',
  about: ['Location: 1 High Street, London', 'Serves: United Kingdom'],
  contact: ['Email: hello@example.com'],
  languages: [{ label: 'Français', url: 'https://example.com/fr/llms.txt' }],
  fullURL: 'https://example.com/llms-full.txt',
  indexURL: 'https://example.com/llms.txt',
}
const entry = (title: string) => ({
  title,
  url: `https://example.com/${title.toLowerCase()}`,
  description: `${title} summary`,
})
describe('llms.txt', () => {
  it('maps the site, with the blog under Optional and links to the full text and languages', () => {
    const text = llmsIndex(site, [
      { heading: 'Blog', entries: [entry('News')], optional: true },
      { heading: 'Services', entries: [entry('Audits')] },
      { heading: 'Case studies', entries: [] },
    ])
    expect(text.startsWith('# Acme Audits\n\n> Accessibility audits for public services.\n')).toBe(
      true,
    )
    expect(text).toContain('[llms-full.txt](https://example.com/llms-full.txt)')
    expect(text).toContain('## Services\n\n- [Audits](https://example.com/audits): Audits summary')
    expect(text).not.toContain('## Case studies')
    // Optional comes after the main lists.
    expect(text.indexOf('## Optional')).toBeGreaterThan(text.indexOf('## Services'))
    expect(text).toContain('## Languages\n\n- [Français](https://example.com/fr/llms.txt)')
  })
  it('gives the full text of services, the questions answered and the verified facts', () => {
    const text = llmsFull(site, {
      services: [{ ...entry('Audits'), text: 'We test with screen readers. '.repeat(400) }],
      questions: [{ question: 'How long?', answer: 'Two weeks.', url: 'https://example.com/faq' }],
      facts: [
        {
          id: 1,
          statement: 'We audited 120 sites.',
          source: {
            title: 'Report',
            publisher: 'Institute',
            url: 'https://r.example',
            date: '2026-03-01',
          },
        },
      ],
    })
    expect(text).toContain('### Audits\n\nURL: https://example.com/audits')
    // Long text is clipped at a word.
    expect(text).toMatch(/\S…\n/)
    expect(text).toContain('### How long?\n\nTwo weeks.\n\nSource: https://example.com/faq')
    expect(text).toContain(
      '- We audited 120 sites. (Source: Report, Institute, 2026-03-01, https://r.example)',
    )
  })
  it('finds the questions a page answers visibly', () => {
    const composition = {
      content: [
        {
          type: 'FAQ',
          props: {
            id: 'f',
            heading: '',
            items: [
              { question: 'Q1?', answer: '**A1**' },
              { question: '', answer: 'skipped' },
            ],
            showDetails: false,
            form: false,
            submitLabel: '',
            successMessage: '',
            structuredData: false,
          },
        },
        {
          type: 'KeyAnswer',
          props: { id: 'k', question: 'Q2?', answer: 'A2', points: [], structuredData: false },
        },
      ],
    }
    expect(pageQuestions(composition, 'https://example.com/p', Date.now())).toEqual([
      { question: 'Q1?', answer: 'A1', url: 'https://example.com/p' },
      { question: 'Q2?', answer: 'A2', url: 'https://example.com/p' },
    ])
  })
  it('serves each language’s copy from the same route', () => {
    expect(siteRoute(new URL('http://localhost/fr/llms.txt'), [])).toEqual({
      kind: 'pass',
      locale: 'fr',
      path: '/llms.txt',
    })
    expect(siteRoute(new URL('http://localhost/fr/llms-full.txt'), [])).toMatchObject({
      path: '/llms-full.txt',
    })
    expect(siteRoute(new URL('http://localhost/llms.txt'), [])).toEqual({
      kind: 'pass',
      locale: 'en',
    })
  })
})
