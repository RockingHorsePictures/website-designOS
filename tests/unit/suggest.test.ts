import { describe, expect, it } from 'vitest'
import {
  changeFor,
  checkSuggestion,
  plainTextFields,
  rationaleFor,
  requestFor,
  suggestionsFrom,
  type SuggestInput,
  type Suggestion,
} from '../../src/lib/ai/suggest'

const record = {
  id: 7,
  title: 'Brand identity',
  summary: 'We are the leading brand studio in Leeds. We design logos and guidelines.',
  seo: {
    title: 'Brand identity',
    description: '',
    topic: '',
    questions: [{ question: 'How long does a rebrand take?' }],
    socialImage: 3,
  },
  serviceType: '',
  related: [2],
  caseStudies: [],
  evidence: [11],
  composition: {
    root: { props: {} },
    content: [
      {
        type: 'FAQ',
        props: {
          id: 'faq-1',
          heading: 'Questions',
          items: [{ question: 'What do you charge?', answer: 'It depends.' }],
          structuredData: true,
        },
      },
    ],
  },
}
const input = (over: Partial<SuggestInput> = {}): SuggestInput => ({
  kind: 'title',
  collection: 'services',
  record,
  locale: 'en',
  facts: [
    { id: 11, statement: 'Founded in 2009' },
    { id: 12, statement: 'Won the 2025 Design Week award for brand identity' },
  ],
  strategy: {
    customerQuestions: 'How much does branding cost?',
    prohibitedClaims: 'leading',
    approvedTerminology: 'brand identity, not branding',
  },
  candidates: [
    { ref: 'services:2', title: 'Web design', summary: '' },
    { ref: 'services:3', title: 'Packaging', summary: '' },
    { ref: 'case-studies:5', title: 'Acme rebrand', summary: '' },
    { ref: 'pages:9', title: 'About', summary: '' },
  ],
  textFields: [
    { path: 'title', label: 'Title', max: 200 },
    { path: 'summary', label: 'Summary', max: 1000 },
    { path: 'seo.title', label: 'Search title', max: 200 },
    { path: 'seo.description', label: 'Search description', max: 320 },
  ],
  siteName: 'Studio',
  ...over,
})

describe('what the AI is asked', () => {
  it('finds the plain-text fields an AI may write, leaving out slugs and rich text', () => {
    const fields = plainTextFields([
      { type: 'text', name: 'title', localized: true },
      { type: 'text', name: 'slug', localized: true },
      { type: 'textarea', name: 'summary', localized: true },
      { type: 'richText', name: 'description', localized: true },
      { type: 'text', name: 'internal' },
      {
        type: 'tabs',
        tabs: [
          { fields: [{ type: 'textarea', name: 'results', localized: true }] },
          {
            fields: [
              {
                type: 'group',
                name: 'seo',
                fields: [
                  { type: 'text', name: 'title', label: 'Search title', localized: true },
                  { type: 'text', name: 'canonical' },
                  { type: 'textarea', name: 'description', localized: true, maxLength: 320 },
                ],
              },
            ],
          },
        ],
      },
    ])
    expect(fields.map((f) => f.path)).toEqual([
      'title',
      'summary',
      'results',
      'seo.title',
      'seo.description',
    ])
    expect(fields.find((f) => f.path === 'seo.description')?.max).toBe(320)
  })
  it('gives the record, verified facts and the strategy, with a JSON schema per kind', () => {
    const request = requestFor(input({ kind: 'links' }))
    const context = JSON.parse(request.context)
    expect(context.approvedFacts).toHaveLength(2)
    expect(context.strategy.prohibitedClaims).toEqual(['leading'])
    expect(context.record.fields.summary).toContain('leading brand studio')
    expect(context.candidates.map((c: { ref: string }) => c.ref)).toContain('pages:9')
    expect(context.linked).toEqual(['services:2'])
    expect(request.schema).toMatchObject({ type: 'object', required: ['links'] })
    expect(request.effort).toBe('low')
    expect(requestFor(input({ kind: 'claims' })).effort).toBe('medium')
    expect(requestFor(input({ kind: 'schema' })).instructions).toContain('serviceType')
    expect(requestFor(input({ kind: 'schema' })).instructions).not.toContain('seo.questions')
  })
})

describe('checking answers', () => {
  it('keeps usable titles, drops unverified facts, too-short and unchanged ones, and repeats', () => {
    const got = suggestionsFrom(input(), {
      options: [
        { text: 'Brand identity design in Leeds', reason: 'Names the place', factIds: [11, 99] },
        { text: 'Brand identity design in Leeds', reason: 'again', factIds: [] },
        { text: 'Brand', reason: 'short', factIds: [] },
        { text: 'Brand identity', reason: 'same as now', factIds: [] },
      ],
    })
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({
      field: 'seo.title',
      factIds: [11],
      action: 'Use as the search title',
    })
  })
  it('puts FAQs in the page’s FAQ section, or the questions list, and skips ones already asked', () => {
    const answer = { answer: 'Most take six to eight weeks.', reason: 'Asked often', factIds: [] }
    const asked = suggestionsFrom(input({ kind: 'faq' }), {
      items: [
        { question: 'How long does a rebrand take?', ...answer },
        { question: 'Do you work with startups?', ...answer },
      ],
    })
    expect(asked.map((s) => s.text)).toEqual(['Do you work with startups?'])
    expect(asked[0].field).toBe('seo.questions')
    const onPage = suggestionsFrom(input({ kind: 'faq', collection: 'pages' }), {
      items: [
        { question: 'What do you charge?', ...answer },
        { question: 'Where are you based?', ...answer },
      ],
    })
    expect(onPage.map((s) => [s.text, s.field])).toEqual([['Where are you based?', 'composition']])
  })
  it('links only to listed records, into the right field, and pages as advice', () => {
    const got = suggestionsFrom(input({ kind: 'links' }), {
      links: [
        { ref: 'services:2', anchor: 'web design', reason: 'already linked' },
        { ref: 'services:3', anchor: 'packaging design', reason: 'Often bought together' },
        { ref: 'case-studies:5', anchor: 'the Acme rebrand', reason: 'Shows the work' },
        { ref: 'pages:9', anchor: 'about us', reason: 'Who we are' },
        { ref: 'services:404', anchor: 'made up', reason: 'not a record' },
      ],
    })
    expect(got.map((s) => [s.ref, s.field, Boolean(s.action)])).toEqual([
      ['services:3', 'related', true],
      ['case-studies:5', 'caseStudies', true],
      ['pages:9', '', false],
    ])
  })
  it('fills only empty structured-data fields', () => {
    const got = suggestionsFrom(input({ kind: 'schema' }), {
      fields: [
        {
          field: 'serviceType',
          value: 'Brand identity design',
          reason: 'From the title',
          factIds: [],
        },
        { field: 'seo.title', value: 'Not a gap', reason: '', factIds: [] },
        { field: 'seo.topic', value: 'Brand identity', reason: '', factIds: [] },
      ],
    })
    expect(got.map((s) => s.field)).toEqual(['serviceType', 'seo.topic'])
  })
  it('translates known, filled fields into another language only', () => {
    const fr = input({ kind: 'translate', targetLocale: 'fr', target: { title: '' } })
    const got = suggestionsFrom(fr, {
      fields: [
        { field: 'title', value: 'Identité de marque' },
        { field: 'seo.description', value: 'Vide en anglais' },
        { field: 'nope', value: 'x' },
      ],
    })
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ field: 'title', locale: 'fr' })
    expect(
      suggestionsFrom(input({ kind: 'translate', targetLocale: 'en' }), {
        fields: [{ field: 'title', value: 'x' }],
      }),
    ).toEqual([])
  })
  it('checks claims: quoted from the record, supported only with verified facts', () => {
    const got = suggestionsFrom(input({ kind: 'claims' }), {
      claims: [
        {
          field: 'summary',
          sentence: 'We are the leading brand studio in Leeds.',
          verdict: 'prohibited',
          rewrite: 'We are a brand studio in Leeds.',
          reason: 'Prohibited claim',
          factIds: [],
        },
        {
          field: 'summary',
          sentence: 'We design logos and guidelines.',
          verdict: 'supported',
          rewrite: '',
          reason: 'Fact 12',
          factIds: [12],
        },
        {
          field: 'summary',
          sentence: 'We won every award going.',
          verdict: 'unsupported',
          rewrite: '',
          reason: 'Invented',
          factIds: [],
        },
        {
          field: 'summary',
          sentence: 'We design logos and guidelines.',
          verdict: 'supported',
          rewrite: '',
          reason: 'No facts',
          factIds: [99],
        },
      ],
    })
    expect(got.map((s) => [s.verdict, s.field, s.action])).toEqual([
      ['prohibited', 'summary', 'Replace the sentence'],
      ['supported', 'evidence', 'Add the supporting facts to “Supporting facts”'],
    ])
  })
  it('refuses a suggestion sent back with a field or fact it may not use', () => {
    const forged: Partial<Suggestion> = {
      kind: 'schema',
      field: 'claimsReviewed',
      text: 'true',
      factIds: [],
    }
    expect(checkSuggestion(input({ kind: 'schema' }), forged)).toBeNull()
    const kind: Partial<Suggestion> = {
      kind: 'title',
      field: 'seo.title',
      text: 'A new search title here',
      factIds: [],
    }
    expect(checkSuggestion(input({ kind: 'description' }), kind)).toBeNull()
  })
})

describe('a checked suggestion passes its own check again, as on Accept', () => {
  const answers: [SuggestInput['kind'], unknown, Partial<SuggestInput>?][] = [
    [
      'title',
      { options: [{ text: 'Brand identity design in Leeds', reason: 'r', factIds: [11] }] },
    ],
    [
      'faq',
      { items: [{ question: 'Where are you based?', answer: 'Leeds.', reason: 'r', factIds: [] }] },
      { collection: 'pages' },
    ],
    ['links', { links: [{ ref: 'services:3', anchor: 'packaging', reason: 'r' }] }],
    [
      'schema',
      {
        fields: [
          { field: 'serviceType', value: 'Brand identity design', reason: 'r', factIds: [] },
        ],
      },
    ],
    [
      'translate',
      { fields: [{ field: 'title', value: 'Identité de marque' }] },
      { targetLocale: 'fr', target: {} },
    ],
    [
      'claims',
      {
        claims: [
          {
            field: 'summary',
            sentence: 'We are the leading brand studio in Leeds.',
            verdict: 'prohibited',
            rewrite: 'We are a brand studio in Leeds.',
            reason: 'r',
            factIds: [],
          },
          {
            field: 'summary',
            sentence: 'We design logos and guidelines.',
            verdict: 'supported',
            rewrite: '',
            reason: 'r',
            factIds: [12],
          },
        ],
      },
    ],
  ]
  it.each(answers)('%s', (kind, data, over = {}) => {
    const checked = suggestionsFrom(input({ kind, ...over }), data)
    expect(checked.length).toBeGreaterThan(0)
    // Through JSON, as it travels to the browser and back.
    for (const s of checked)
      expect(checkSuggestion(input({ kind, ...over }), JSON.parse(JSON.stringify(s)))).toEqual(s)
  })
})

describe('accepting', () => {
  const accepted = (
    kind: SuggestInput['kind'],
    data: unknown,
    over: Partial<SuggestInput> = {},
  ) => {
    const [s] = suggestionsFrom(input({ kind, ...over }), data)
    return s
  }
  it('sets a search field, keeping the rest of the group', () => {
    const s = accepted('title', {
      options: [{ text: 'Brand identity design in Leeds', reason: '', factIds: [] }],
    })
    expect(changeFor(s, record)).toEqual({
      seo: { ...record.seo, title: 'Brand identity design in Leeds' },
    })
  })
  it('adds an FAQ to the page’s FAQ section, or starts one', () => {
    const s = accepted(
      'faq',
      { items: [{ question: 'Where are you based?', answer: 'Leeds.', reason: '', factIds: [] }] },
      { collection: 'pages' },
    )
    const change = changeFor(s, record) as {
      composition: { content: { props: { items: unknown[] } }[] }
    }
    expect(change.composition.content[0].props.items).toHaveLength(2)
    expect(record.composition.content[0].props.items).toHaveLength(1)
    const fresh = changeFor(
      s,
      { composition: { root: { props: {} }, content: [] } },
      () => 'faq-new',
    ) as { composition: { content: unknown[] } }
    expect(fresh.composition.content).toEqual([
      {
        type: 'FAQ',
        props: {
          id: 'faq-new',
          heading: 'Questions',
          items: [{ question: 'Where are you based?', answer: 'Leeds.' }],
          structuredData: true,
        },
      },
    ])
    const listed = accepted('faq', {
      items: [{ question: 'Where are you based?', answer: 'Leeds.', reason: '', factIds: [] }],
    })
    expect(changeFor(listed, record)).toEqual({
      seo: {
        ...record.seo,
        questions: [...record.seo.questions, { question: 'Where are you based?' }],
      },
    })
  })
  it('adds links and supporting facts, and replaces a claim’s sentence', () => {
    const link = accepted('links', {
      links: [{ ref: 'services:3', anchor: 'packaging', reason: '' }],
    })
    expect(changeFor(link, record)).toEqual({ related: [2, 3] })
    const [prohibited, supported] = suggestionsFrom(input({ kind: 'claims' }), {
      claims: [
        {
          field: 'summary',
          sentence: 'We are the leading brand studio in Leeds.',
          verdict: 'prohibited',
          rewrite: 'We are a brand studio in Leeds.',
          reason: '',
          factIds: [],
        },
        {
          field: 'summary',
          sentence: 'We design logos and guidelines.',
          verdict: 'supported',
          rewrite: '',
          reason: '',
          factIds: [12],
        },
      ],
    })
    expect(changeFor(prohibited, record)).toEqual({
      summary: 'We are a brand studio in Leeds. We design logos and guidelines.',
    })
    expect(changeFor(supported, record)).toEqual({ evidence: [11, 12] })
    expect(() => changeFor(prohibited, { ...record, summary: 'Rewritten since.' })).toThrow(
      /changed since/,
    )
    const removal = { ...prohibited, detail: '', action: 'Remove the sentence' }
    expect(changeFor(removal, record)).toEqual({ summary: 'We design logos and guidelines.' })
  })
  it('won’t accept advice, and names who accepted and the facts in the log', () => {
    const page = accepted('links', { links: [{ ref: 'pages:9', anchor: 'about', reason: '' }] })
    expect(() => changeFor(page, record)).toThrow(/advice only/)
    const s = accepted('title', {
      options: [
        { text: 'Brand identity design in Leeds', reason: 'Names the place', factIds: [11] },
      ],
    })
    expect(rationaleFor(s, 'Sam')).toBe(
      'Search title suggested by AI and accepted by Sam. Names the place. Facts: #11.',
    )
  })
})
