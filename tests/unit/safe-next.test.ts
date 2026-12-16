import { describe, expect, it } from 'vitest'
import { safeNext } from '../../src/lib/auth/google'

describe('where Google sign-in returns to', () => {
  it('keeps any path on this site', () => {
    expect(safeNext('/admin/collections/pages/5')).toBe('/admin/collections/pages/5')
    expect(safeNext('/editor/12?collection=blocks')).toBe('/editor/12?collection=blocks')
    expect(safeNext('/connect-ai')).toBe('/connect-ai')
    // Encoded characters stay encoded: still a path on this site.
    expect(safeNext('/%0d%0a')).toBe('/%0d%0a')
  })
  it('never leaves the site', () => {
    for (const next of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '/ok space',
      '',
      null,
    ])
      expect(safeNext(next)).toBe('/admin')
  })
})
