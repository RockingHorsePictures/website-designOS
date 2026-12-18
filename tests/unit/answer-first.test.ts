import { describe, expect, it } from 'vitest'
import { compositionSchema } from '../../src/editor/registry/schema'
import { schemaFor } from '../../src/lib/search/metadata'
import { auditContent } from '../../src/lib/quality'

// Answer-first patterns: a Key answer before the detail, a Summary, and a Comparison table.
const answer = (words: number) => Array.from({ length: words }, () => 'word').join(' ')
const page = (content: unknown[]) =>
  ({
    id: 1,
    title: 'Pricing',
    slug: 'pricing',
    summary: 'S',
    updatedAt: '',
    createdAt: '',
    composition: { root: { props: {} }, content },
  }) as never
const keyAnswer = (props: Record<string, unknown>) => ({
  type: 'KeyAnswer',
  props: { id: 'k', question: '', answer: '', points: [], structuredData: true, ...props },
})
const comparison = {
  type: 'Comparison',
  props: {
    id: 'c',
    heading: 'Plans compared',
    intro: '',
    caption: '',
    columns: [{ label: 'Basic' }, { label: 'Pro' }],
    rows: [
      { label: 'Price', cells: [{ value: '£10' }, { value: '£20' }] },
      { label: 'Support', cells: [{ value: 'Email' }] },
    ],
  },
}
describe('answer-first sections', () => {
  it('stores a key answer, a summary and a comparison', () => {
    const parsed = compositionSchema.safeParse({
      root: { props: {} },
      content: [
        keyAnswer({ question: 'How much does it cost?', answer: 'From £10 a month.' }),
        { type: 'Summary', props: { id: 's', heading: 'In short', points: [{ text: 'Cheap' }] } },
        comparison,
      ],
    })
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true)
  })
  it('describes a key answer that asks a question in the page’s FAQPage', () => {
    const graph = schemaFor(
      page([]),
      'pages',
      { id: 1, companyName: 'Acme' } as never,
      {
        root: { props: {} },
        content: [
          keyAnswer({ question: 'How much does it cost?', answer: 'From £10 a month.' }),
          keyAnswer({ id: 'k2', question: 'Hidden?', answer: 'No.', structuredData: false }),
          keyAnswer({ id: 'k3', answer: 'No question, so not a Q&A.' }),
        ],
      } as never,
    )['@graph']
    expect(graph.find((n) => n['@type'] === 'FAQPage')?.mainEntity).toEqual([
      {
        '@type': 'Question',
        name: 'How much does it cost?',
        acceptedAnswer: { '@type': 'Answer', text: 'From £10 a month.' },
      },
    ])
  })
  it('asks for a short answer and a complete, labelled table', () => {
    const advice = (content: unknown[]) =>
      auditContent(page(content) as never).map((f) => f.message)
    expect(advice([keyAnswer({ answer: answer(30) })]).join()).not.toMatch(/40–60 words/)
    expect(advice([keyAnswer({ answer: answer(120) })]).join()).toMatch(/120 words.*40–60 words/)
    expect(advice([keyAnswer({ answer: '' })]).join()).toMatch(/write the answer/)
    expect(advice([comparison]).join()).toMatch(/1 row\(s\) have fewer values than the 2 options/)
    expect(
      advice([{ ...comparison, props: { ...comparison.props, heading: '', caption: '' } }]).join(),
    ).toMatch(/heading or a caption/)
  })
})
