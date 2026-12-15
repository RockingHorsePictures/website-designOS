import { beforeAll, describe, expect, it } from 'vitest'
import { cookieValue, makeShareToken, verifyShareToken } from '../../src/lib/preview-access'

beforeAll(() => {
  process.env.PAYLOAD_SECRET ||= 'unit-test-secret-not-for-production'
})

describe('Preview share links', () => {
  const now = Date.UTC(2026, 11, 15)
  it('accept a link until it expires', () => {
    const { token, expires } = makeShareToken(3, 7, now)
    expect(expires.toISOString()).toBe('2026-12-22T00:00:00.000Z')
    expect(verifyShareToken(token, 3, now)?.expires).toEqual(expires)
    expect(verifyShareToken(token, 3, expires.getTime() - 1000)).not.toBeNull()
    expect(verifyShareToken(token, 3, expires.getTime())).toBeNull()
  })
  it('refuse revoked, forged and malformed links', () => {
    const { token } = makeShareToken(3, 7, now)
    expect(verifyShareToken(token, 4, now)).toBeNull()
    const [expires, epoch, signature] = token.split('.')
    expect(verifyShareToken(`${Number(expires) + 86_400}.${epoch}.${signature}`, 3, now)).toBeNull()
    expect(verifyShareToken(`${expires}.4.${signature}`, 4, now)).toBeNull()
    for (const bad of ['', 'x', `${expires}.${epoch}`, `${token}x`, null, undefined])
      expect(verifyShareToken(bad, 3, now)).toBeNull()
  })
  it('accept only the exact signature text', () => {
    // The last character of a 43-character base64url signature carries two spare bits: every
    // variant decodes to the same bytes, and none but the original may be accepted.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    for (let epoch = 0; epoch < 40; epoch++) {
      const { token } = makeShareToken(epoch, 7, now)
      const last = alphabet.indexOf(token.at(-1)!)
      for (let spare = 0; spare < 4; spare++) {
        const variant = token.slice(0, -1) + alphabet[(last & ~3) | spare]
        if (variant === token) expect(verifyShareToken(variant, epoch, now)).not.toBeNull()
        else expect(verifyShareToken(variant, epoch, now)).toBeNull()
      }
    }
  })
  it('depend on the site secret', () => {
    const { token } = makeShareToken(0, 7, now)
    const saved = process.env.PAYLOAD_SECRET
    process.env.PAYLOAD_SECRET = 'another-site'
    try {
      expect(verifyShareToken(token, 0, now)).toBeNull()
    } finally {
      process.env.PAYLOAD_SECRET = saved
    }
  })
  it('read the cookie', () => {
    expect(cookieValue('a=1; designos_preview_share=x.y.z; b=2', 'designos_preview_share')).toBe(
      'x.y.z',
    )
    expect(cookieValue(null, 'designos_preview_share')).toBeNull()
  })
})
