import { describe, expect, it } from 'vitest'
import {
  consentCategoriesOf,
  consentItems,
  consentRecord,
  currentConsent,
  googleConsent,
  parseConsent,
} from '../../src/lib/consent'

describe('cookie consent', () => {
  it('asks only for services that set cookies', () => {
    expect(consentItems({ analytics: { provider: 'ga4' } })).toEqual(['analytics:ga4'])
    for (const provider of ['none', 'vercel', 'plausible', 'fathom', 'umami'])
      expect(consentItems({ analytics: { provider } })).toEqual([])
    expect(consentItems(null)).toEqual([])
    expect(consentCategoriesOf(['analytics:ga4'])).toEqual(['analytics'])
    expect(consentCategoriesOf(['marketing:x', 'analytics:ga4'])).toEqual([
      'analytics',
      'marketing',
    ])
  })

  it('asks again when a service is added, not when one is removed or the wording changes', () => {
    const answered = consentRecord(['analytics:ga4'], { analytics: true, marketing: false })
    const stored = parseConsent(JSON.stringify(answered))
    expect(stored).toMatchObject({ v: 1, items: ['analytics:ga4'], analytics: true })
    expect(currentConsent(stored, ['analytics:ga4'])).toEqual(stored)
    expect(currentConsent(stored, [])).toEqual(stored)
    expect(currentConsent(stored, ['analytics:ga4', 'marketing:ads'])).toBeNull()
    expect(currentConsent(null, ['analytics:ga4'])).toBeNull()
  })

  it('ignores answers it cannot read, including the old uncategorised one', () => {
    for (const raw of [null, '', 'granted', 'denied', '{', '{"v":2}', '{"v":1,"items":"x"}'])
      expect(parseConsent(raw), String(raw)).toBeNull()
    expect(
      parseConsent(JSON.stringify({ v: 1, items: [], analytics: 'yes', marketing: false })),
    ).toBeNull()
  })

  it('sends Google every Consent Mode v2 signal denied until the visitor allows it', () => {
    expect(googleConsent(null)).toEqual({
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
    expect(googleConsent({ analytics: true, marketing: false })).toEqual({
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
    expect(Object.values(googleConsent({ analytics: false, marketing: true }))).toEqual([
      'denied',
      'granted',
      'granted',
      'granted',
    ])
  })
})
