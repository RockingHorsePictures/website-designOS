import { describe, expect, it } from 'vitest'
import { byNewest, neighbours, sameCategory } from '@/lib/blog'
import { plainTextOf, readingMinutes } from '@/lib/reading-time'

const post = (id: number, date: string, categories: number[] = []) => ({
  id,
  date,
  createdAt: date,
  categories,
})
const paragraph = (text: string) => ({ type: 'paragraph', children: [{ type: 'text', text }] })
const body = (...texts: string[]) => ({ root: { type: 'root', children: texts.map(paragraph) } })

describe('reading time', () => {
  it('counts words at about 220 a minute, with a one-minute floor', () => {
    expect(readingMinutes(body('Just a few words.'))).toBe(1)
    expect(readingMinutes(body(Array(1100).fill('word').join(' ')))).toBe(5)
    expect(readingMinutes(body())).toBe(0)
    expect(readingMinutes(null)).toBe(0)
  })
  it('reads every nested node, and counts unspaced scripts by character', () => {
    const nested = {
      root: {
        children: [
          { type: 'list', children: [{ type: 'listitem', children: [{ text: 'one two' }] }] },
        ],
      },
    }
    expect(plainTextOf(nested).trim().split(/\s+/)).toEqual(['one', 'two'])
    expect(readingMinutes(body('日本語'.repeat(500)))).toBe(3)
    // Hyphenated and apostrophe words count once.
    expect(readingMinutes(body(Array(440).fill("owner's well-known").join(' ')))).toBe(4)
  })
})

describe('previous and next posts', () => {
  const listing = [post(3, '2026-03-01'), post(2, '2026-02-01'), post(1, '2026-01-01')]
  it('names neighbours by date in the newest-first listing', () => {
    expect(neighbours(listing, 2)).toMatchObject({ newer: { id: 3 }, older: { id: 1 } })
    expect(neighbours(listing, 3)).toMatchObject({ newer: null, older: { id: 2 } })
    expect(neighbours(listing, 1)).toMatchObject({ newer: { id: 2 }, older: null })
    expect(neighbours(listing, 9)).toEqual({ newer: null, older: null })
  })
  it('follows an oldest-first listing too', () => {
    const oldest = [...listing].reverse()
    expect(neighbours(oldest, 2)).toMatchObject({ newer: { id: 3 }, older: { id: 1 } })
    expect(neighbours(oldest, 1)).toMatchObject({ newer: { id: 2 }, older: null })
  })
})

describe('suggested posts', () => {
  it('picks up to three newest posts sharing a category, never the post itself', () => {
    const posts = [
      post(1, '2026-01-01', [7]),
      post(2, '2026-02-01', [8]),
      post(3, '2026-03-01', [7, 8]),
      post(4, '2026-04-01', [7]),
      post(5, '2026-05-01', [7]),
      post(6, '2026-06-01', [9]),
    ]
    expect(sameCategory(posts, posts[0]).map((p) => p.id)).toEqual([5, 4, 3])
    expect(sameCategory(posts, posts[5])).toEqual([])
    expect(sameCategory(posts, post(10, '2026-01-01'))).toEqual([])
    // Populated categories match by ID.
    expect(
      sameCategory(posts, { ...post(11, '2026-01-01'), categories: [{ id: 8 }] }).map((p) => p.id),
    ).toEqual([3, 2])
  })
  it('orders the same date by ID', () => {
    expect([post(1, '2026-01-01'), post(2, '2026-01-01')].sort(byNewest).map((p) => p.id)).toEqual([
      2, 1,
    ])
  })
})
