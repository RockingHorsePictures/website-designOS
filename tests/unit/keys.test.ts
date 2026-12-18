import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { purposeKey } from '../../src/lib/keys'
import { environmentSecret, legacySecret } from '../../src/lib/site-secret'

beforeAll(() => {
  process.env.PAYLOAD_SECRET ||= 'unit-test-secret-not-for-production'
})

describe('purpose keys', () => {
  it('differ per purpose and are stable', () => {
    expect(purposeKey('page-password').equals(purposeKey('page-password'))).toBe(true)
    expect(purposeKey('page-password').equals(purposeKey('google-sign-in'))).toBe(false)
    expect(purposeKey('page-password')).toHaveLength(32)
  })
})

describe('site secret', () => {
  it('matches the value sites derived before 1.0, so updating signs nobody out', () => {
    const url = 'postgres://u:p@host/db'
    const before = createHash('sha256').update(`design-os|payload|${url}`).digest('base64url')
    expect(legacySecret({ DATABASE_URL: url })).toBe(before)
    expect(legacySecret({ DATABASE_URL: url, DATABASE_URL_UNPOOLED: 'postgres://x' })).not.toBe(
      before,
    )
    expect(legacySecret({})).toBeNull()
  })
  it('gives code previews their own secret', () => {
    expect(environmentSecret('stored', { VERCEL_ENV: 'production' })).toBe('stored')
    expect(environmentSecret('stored', {})).toBe('stored')
    const preview = environmentSecret('stored', { VERCEL_ENV: 'preview' })
    expect(preview).not.toBe('stored')
    expect(preview.length).toBeGreaterThanOrEqual(32)
    expect(environmentSecret('stored', { VERCEL_ENV: 'preview' })).toBe(preview)
  })
})
