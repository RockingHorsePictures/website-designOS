import { describe, expect, it } from 'vitest'
import { keyExpired, keyExpiry, newKeyExpiry } from '../../src/lib/ai-live/expiry'

const now = new Date('2026-12-15T12:00:00Z')
const days = (n: number) => new Date(now.getTime() + n * 86_400_000)

describe('AI connection key expiry', () => {
  it('lasts 90 days', () => {
    expect(newKeyExpiry(now).toISOString()).toBe(days(90).toISOString())
  })
  it('asks for renewal from 14 days before', () => {
    expect(keyExpiry(days(15), now)).toMatchObject({ expired: false, renewSoon: false })
    expect(keyExpiry(days(14), now)).toMatchObject({
      expired: false,
      renewSoon: true,
      daysLeft: 14,
    })
    expect(keyExpiry(days(0.5), now)).toMatchObject({ renewSoon: true, daysLeft: 1 })
  })
  it('expires on the date, and a key without one counts as expired', () => {
    expect(keyExpired(days(0), now)).toBe(true)
    expect(keyExpired(days(-1), now)).toBe(true)
    expect(keyExpired(days(1), now)).toBe(false)
    expect(keyExpired(null, now)).toBe(true)
    expect(keyExpired(undefined, now)).toBe(true)
  })
})
