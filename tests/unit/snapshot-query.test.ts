import { describe, expect, it } from 'vitest'
import {
  checkOptions,
  matches,
  paginate,
  sortBy,
  UnsupportedQuery,
} from '../../src/lib/snapshot-query'

const docs = [
  { id: 1, title: 'Alpha', slug: 'alpha', date: '2026-01-02', tags: [3, 4], author: { id: 9 } },
  { id: 2, title: 'beta', slug: 'beta', date: '2026-03-01', tags: [], author: 8, summary: '' },
  { id: 10, title: 'Gamma', slug: 'gamma', date: '2025-12-31', author: null },
]
const ids = (where: unknown) => docs.filter((doc) => matches(doc, where)).map((doc) => doc.id)

describe('released content queries', () => {
  it('supports Payload’s common operators', () => {
    expect(ids({ slug: { equals: 'beta' } })).toEqual([2])
    expect(ids({ slug: { not_equals: 'beta' } })).toEqual([1, 10])
    expect(ids({ id: { in: [1, '10'] } })).toEqual([1, 10])
    expect(ids({ id: { not_in: [1] } })).toEqual([2, 10])
    expect(ids({ summary: { exists: true } })).toEqual([])
    expect(ids({ author: { exists: false } })).toEqual([10])
    expect(ids({ date: { greater_than: '2026-01-02' } })).toEqual([2])
    expect(ids({ date: { greater_than_equal: '2026-01-02' } })).toEqual([1, 2])
    expect(ids({ date: { less_than: '2026-01-01' } })).toEqual([10])
    expect(ids({ id: { less_than_equal: 2 } })).toEqual([1, 2])
    expect(ids({ title: { contains: 'AM' } })).toEqual([10])
    // A relationship may be stored populated or as an ID; a list matches any of its values.
    expect(ids({ author: { equals: 9 } })).toEqual([1])
    expect(ids({ 'author.id': { equals: 9 } })).toEqual([1])
    expect(ids({ tags: { equals: 4 } })).toEqual([1])
    expect(ids({ tags: { in: [3] } })).toEqual([1])
    expect(ids({ or: [{ id: { equals: 1 } }, { and: [{ id: { equals: 2 } }] }] })).toEqual([1, 2])
  })

  it('refuses what it cannot honour instead of returning everything', () => {
    for (const where of [
      { title: { like: 'Al' } },
      { title: { near: '1,2' } },
      { title: 'Alpha' },
      { or: { id: { equals: 1 } } },
      { id: { in: 1 } },
      [],
    ])
      expect(() => ids(where)).toThrow(UnsupportedQuery)
    expect(() => checkOptions({ collection: 'pages', locale: 'fr' })).toThrow(/"locale" option/)
    // `select` only narrows workspace reads: released documents come whole (more fields, never
    // fewer), so it is accepted.
    expect(() => checkOptions({ collection: 'pages', select: { title: true } })).not.toThrow()
    expect(() => checkOptions({ collection: 'pages', limit: -1 })).toThrow(/limit/)
    expect(() =>
      checkOptions({ collection: 'pages', draft: true, overrideAccess: false, depth: 1 }),
    ).not.toThrow()
    expect(() => sortBy(docs, 42)).toThrow(UnsupportedQuery)
  })

  it('sorts by one field or several', () => {
    expect(sortBy(docs, 'title').map((d) => d.id)).toEqual([1, 2, 10])
    expect(sortBy(docs, '-date').map((d) => d.id)).toEqual([2, 1, 10])
    expect(
      sortBy(
        [
          { a: 1, b: 2 },
          { a: 1, b: 1 },
        ],
        'a,-b',
      ),
    ).toEqual([
      { a: 1, b: 2 },
      { a: 1, b: 1 },
    ])
  })

  it('pages like Payload, and returns everything without pagination', () => {
    const many = Array.from({ length: 25 }, (_, i) => i)
    expect(paginate(many, {})).toMatchObject({
      docs: many.slice(0, 10),
      totalDocs: 25,
      totalPages: 3,
      hasNextPage: true,
      nextPage: 2,
    })
    expect(paginate(many, { limit: 10, page: 3 })).toMatchObject({
      docs: many.slice(20),
      hasNextPage: false,
      hasPrevPage: true,
    })
    expect(paginate(many, { pagination: false }).docs).toHaveLength(25)
    expect(paginate(many, { limit: 0 }).docs).toHaveLength(25)
    expect(paginate(many, { pagination: false, limit: 5 }).docs).toHaveLength(5)
  })
})
