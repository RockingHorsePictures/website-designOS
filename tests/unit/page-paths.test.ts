import { describe, expect, it } from 'vitest'
import { ancestorSlugs, docPath, maxPageDepth, pagePaths } from '@/lib/page-paths'

describe('nested page paths', () => {
  it('builds each path from the parents above it', () => {
    const paths = pagePaths([
      { id: 3, slug: 'leadership', parent: 2 },
      { id: 1, slug: 'about', parent: null },
      { id: 2, slug: 'team', parent: { id: 1 } },
      { id: 4, slug: 'contact' },
    ])
    expect(Object.fromEntries(paths)).toEqual({
      '1': 'about',
      '2': 'about/team',
      '3': 'about/team/leadership',
      '4': 'contact',
    })
  })
  it('puts a page at the top when its parent is missing, home, itself or a loop', () => {
    const paths = pagePaths([
      { id: 1, slug: 'home' },
      { id: 2, slug: 'under-home', parent: 1 },
      { id: 3, slug: 'orphan', parent: 99 },
      { id: 4, slug: 'self', parent: 4 },
      { id: 5, slug: 'a', parent: 6 },
      { id: 6, slug: 'b', parent: 5 },
    ])
    expect(paths.get('1')).toBe('home')
    expect(paths.get('2')).toBe('under-home')
    expect(paths.get('3')).toBe('orphan')
    expect(paths.get('4')).toBe('self')
    // A loop ends: one of the pair sits at the top, the other under it.
    expect([paths.get('5'), paths.get('6')].sort()).toEqual(['b', 'b/a'])
  })
  it('stops at the deepest level allowed', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      slug: `p${i + 1}`,
      parent: i ? i : null,
    }))
    const deepest = pagePaths(rows).get('12')!
    expect(deepest.split('/').length).toBeLessThanOrEqual(maxPageDepth)
    expect(deepest.endsWith('/p12')).toBe(true)
  })
  it('gives each record its address', () => {
    expect(docPath('pages', { slug: 'team', path: 'about/team' })).toBe('/about/team')
    // Releases made before nested pages carry no path.
    expect(docPath('pages', { slug: 'team' })).toBe('/team')
    expect(docPath('pages', { slug: 'home', path: 'home' })).toBe('/')
    // Only pages nest.
    expect(docPath('posts', { slug: 'hello', path: 'x/hello' })).toBe('/blog/hello')
    expect(ancestorSlugs('about/team/leadership')).toEqual(['about', 'team'])
    expect(ancestorSlugs('contact')).toEqual([])
  })
})
