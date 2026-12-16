import { describe, expect, it } from 'vitest'
import { retentionCutoff } from '../../src/lib/enquiry-retention'

describe('enquiry retention', () => {
  const now = new Date('2026-12-15T12:00:00Z')
  it('counts whole months back, 12 by default', () => {
    expect(retentionCutoff('12', now)?.toISOString()).toBe('2025-12-15T12:00:00.000Z')
    expect(retentionCutoff(null, now)?.toISOString()).toBe('2025-12-15T12:00:00.000Z')
    expect(retentionCutoff('3', now)?.toISOString()).toBe('2026-09-15T12:00:00.000Z')
    expect(retentionCutoff('36', now)?.toISOString()).toBe('2023-12-15T12:00:00.000Z')
  })
  it('keeps everything when told to, or for an unknown value', () => {
    expect(retentionCutoff('keep', now)).toBeNull()
    expect(retentionCutoff('soon', now)).toBeNull()
  })
})
