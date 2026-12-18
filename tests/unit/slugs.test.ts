import { describe, expect, it } from 'vitest'
import { slugify } from '../../src/lib/slugs'

describe('slugs from titles', () => {
  it('makes lowercase, hyphenated, accent-free addresses', () => {
    expect(slugify('Café & Bar — Soho')).toBe('cafe-and-bar-soho')
    expect(slugify("  What's new?  ")).toBe('whats-new')
    expect(slugify('Über uns / Team')).toBe('uber-uns-team')
    expect(slugify('---')).toBe('')
    expect(slugify('2026 Plans')).toBe('2026-plans')
  })
  it('stays short without a trailing hyphen', () => {
    const slug = slugify('word '.repeat(40))
    expect(slug.length).toBeLessThanOrEqual(80)
    expect(slug.endsWith('-')).toBe(false)
  })
})
