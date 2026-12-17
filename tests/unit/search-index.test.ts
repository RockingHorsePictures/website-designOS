import { describe, expect, it } from 'vitest'
import {
  buildSearchIndex,
  editDistance,
  searchIndex,
  snippet,
  stem,
  terms,
} from '@/lib/search-index'
import { searchDocuments } from '@/lib/site-search'

const doc = (id: number, title: string, summary = '', text = '', extra = {}) => ({
  collection: 'pages' as const,
  doc: { id, title, slug: `p${id}`, summary, text, ...extra },
})
const textOf = (d: Record<string, unknown>) => String(d.text || '')
const ids = (index: ReturnType<typeof buildSearchIndex>, q: string) =>
  searchIndex(index, q).matches.map((m) => m.id)

describe('site search index', () => {
  it('stems English and Romance-language endings', () => {
    expect(stem('studies')).toBe('study')
    expect(stem('designs')).toBe('design')
    expect(stem('designing')).toBe('design')
    expect(stem('running')).toBe('run')
    expect(stem('boxes')).toBe('box')
    expect(stem('process')).toBe('process')
    expect(stem('speed')).toBe('speed')
    expect(stem('projets', 'fr')).toBe('projet')
    expect(stem('servicios', 'es')).toBe('servicio')
    expect(stem('häuser', 'de')).toBe('häuser')
  })
  it('splits words in every script', () => {
    expect(terms('Café Déjà-vu', 'fr')).toEqual(['cafe', 'deja', 'vu'])
    // Hindi vowel signs stay part of their word.
    expect(terms('डिज़ाइन सेवा', 'hi')).toHaveLength(2)
    // Chinese and Japanese runs become overlapping pairs.
    expect(terms('网站设计', 'zh')).toEqual(['网站', '站设', '设计'])
  })
  it('needs every word, ranks title over summary over text, and skips protected records', () => {
    const index = buildSearchIndex(
      [
        doc(1, 'Notes', 'Brand films for clients', ''),
        doc(2, 'Brand films', 'Video work', ''),
        doc(3, 'Archive', '', 'We once made brand films'),
        doc(4, 'Brand films secret', '', '', { visibility: 'password' }),
        doc(5, 'Brand films hidden', '', '', { seo: { noindex: true } }),
      ],
      'en',
      textOf,
    )
    expect(index.docs.map(([, id]) => id)).toEqual(['1', '2', '3'])
    expect(ids(index, 'brand films')).toEqual(['2', '1', '3'])
    expect(ids(index, 'brand zebra')).toEqual([])
    expect(ids(index, '')).toEqual([])
  })
  it('matches stems, the start of longer words and typos', () => {
    const index = buildSearchIndex(
      [
        doc(1, 'Case studies'),
        doc(2, 'Photography'),
        doc(3, 'Accessibility review'),
        doc(4, 'Specialist work'),
      ],
      'en',
      textOf,
    )
    expect(ids(index, 'case study')).toEqual(['1'])
    expect(ids(index, 'photo')).toEqual(['2'])
    expect(ids(index, 'acessibility')).toEqual(['3'])
    expect(ids(index, 'acessibilty')).toEqual(['3'])
    // Short words need an exact match: no prefix or typo below four letters.
    expect(ids(index, 'spe')).toEqual([])
    expect(ids(index, 'speed')).toEqual([])
  })
  it('ignores the most common English words unless nothing else is asked', () => {
    const index = buildSearchIndex([doc(1, 'Pricing'), doc(2, 'The team')], 'en', textOf)
    expect(ids(index, 'the pricing')).toEqual(['1'])
    expect(ids(index, 'the')).toEqual(['2'])
  })
  it('counts transpositions as one typo and stops early', () => {
    expect(editDistance('form', 'from', 1)).toBe(1)
    expect(editDistance('design', 'desing', 1)).toBe(1)
    expect(editDistance('design', 'banana', 2)).toBe(3)
  })
  it('shows the words around the first match, marked', () => {
    const text = `${'Lorem ipsum dolor sit amet '.repeat(4)}we build accessible websites for charities ${'and more words follow here '.repeat(4)}`
    const parts = snippet(text, new Set(['accessible']), 'en')!
    expect(parts[0]).toEqual({ text: '… ', mark: false })
    expect(parts.find((p) => p.mark)).toEqual({ text: 'accessible', mark: true })
    expect(parts.at(-1)!.text.endsWith(' …')).toBe(true)
    expect(
      parts
        .map((p) => p.text)
        .join('')
        .split(/\s+/).length,
    ).toBeLessThan(30)
    expect(snippet('Nothing here', new Set(['zebra']), 'en')).toBeNull()
  })
  it('gives results with address, kind and snippet', () => {
    const hits = searchDocuments('brand films', [
      {
        collection: 'posts',
        doc: {
          id: 9,
          title: 'News',
          slug: 'news',
          summary: 'Update',
          body: { root: { children: [{ text: 'We made brand films this year' }] } },
        },
      },
    ])
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ path: '/blog/news', kind: 'kindPost' })
    expect(hits[0].snippet!.filter((p) => p.mark).map((p) => p.text)).toEqual(['brand', 'films'])
  })
})
