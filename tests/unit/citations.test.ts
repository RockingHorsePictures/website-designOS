import { describe, expect, it } from 'vitest'
import { citationSchema, citedFactIds, publicFact } from '../../src/lib/public-facts'
import { schemaFor } from '../../src/lib/search/metadata'
import { auditContent } from '../../src/lib/quality'
import { sectionSchemas } from '../../src/editor/registry/schema'

// Citations (owner decision 2026-12-17): only verified facts a person has opted in are public,
// with their public source; internal notes never leave the admin.
const fact = {
  id: 7,
  statement: 'We have audited 120 public-sector websites.',
  verification: 'verified',
  citable: true,
  sourceNote: 'Internal: from the CRM export, ask Sam',
  notes: 'Do not quote the client list',
  publicSource: {
    title: 'Annual report 2026',
    publisher: 'Acme Ltd',
    url: 'https://example.com/report',
    date: '2026-03-01T12:00:00.000Z',
  },
}
describe('public facts', () => {
  it('shows only a verified fact a person has opted in, with its public source', () => {
    expect(publicFact(fact)).toEqual({
      id: 7,
      statement: fact.statement,
      source: {
        title: 'Annual report 2026',
        publisher: 'Acme Ltd',
        url: 'https://example.com/report',
        date: '2026-03-01',
      },
    })
    expect(JSON.stringify(publicFact(fact))).not.toMatch(/CRM|client list/)
    expect(publicFact({ ...fact, citable: false })).toBeNull()
    expect(publicFact({ ...fact, verification: 'pending' })).toBeNull()
    expect(publicFact({ ...fact, publicSource: { title: ' ' } })).toBeNull()
    // Only an https address is linked.
    expect(
      publicFact({ ...fact, publicSource: { title: 'T', url: 'javascript:alert(1)' } })?.source.url,
    ).toBeNull()
  })
  it('finds the facts Citation and Sources sections show, once each', () => {
    expect(
      citedFactIds([
        { type: 'Citation', props: { factId: 7 } },
        { type: 'Sources', props: { items: [{ factId: 9 }, { factId: 7 }, { factId: null }] } },
        { type: 'Stats', props: { items: [{ factId: 3 }] } },
      ]),
    ).toEqual([7, 9])
  })
  it('marks up the works a page cites', () => {
    const cited = publicFact(fact)!
    expect(citationSchema(cited)).toEqual({
      '@type': 'CreativeWork',
      name: 'Annual report 2026',
      publisher: { '@type': 'Organization', name: 'Acme Ltd' },
      url: 'https://example.com/report',
      datePublished: '2026-03-01',
    })
    const page = schemaFor(
      {
        id: 1,
        title: 'Results',
        slug: 'results',
        summary: 'S',
        updatedAt: '',
        createdAt: '',
      } as never,
      'pages',
      { id: 1, companyName: 'Acme' } as never,
      null,
      undefined,
      undefined,
      [],
      { citations: [cited] },
    )
    expect(page['@graph'].find((n) => n['@type'] === 'WebPage')?.citation).toHaveLength(1)
  })
  it('asks for a fact in an empty Citation or Sources section', () => {
    const composition = {
      root: { props: {} },
      content: [
        { type: 'Citation', props: { id: 'c', factId: null } },
        { type: 'Sources', props: { id: 's', heading: 'Sources', items: [] } },
      ],
    }
    expect(sectionSchemas.Citation.safeParse(composition.content[0]).success).toBe(true)
    const advice = auditContent({ title: 'T', slug: 't', composition } as never).map(
      (f) => f.message,
    )
    expect(advice.some((m) => m.includes('choose the approved fact to cite'))).toBe(true)
    expect(advice.some((m) => m.includes('whose sources to list'))).toBe(true)
  })
})
