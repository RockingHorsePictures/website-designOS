import { describe, expect, it } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import {
  maxClockSkew,
  publicKeyFrom,
  publicKeyText,
  requestHeader,
  signBody,
  siteKey,
  verifiedRequest,
  verifyBody,
} from '@/lib/fleet-status'

const fleet = generateKeyPairSync('ed25519')
const fleetPublic = publicKeyFrom(publicKeyText(fleet.privateKey))
const origin = 'https://www.example.com'
const now = Date.parse('2026-12-17T12:00:00Z')

describe('fleet status signatures', () => {
  it('derives a stable site key from the site secret, different for each secret', () => {
    const a = publicKeyText(siteKey('a'.repeat(48)))
    expect(publicKeyText(siteKey('a'.repeat(48)))).toBe(a)
    expect(publicKeyText(siteKey('b'.repeat(48)))).not.toBe(a)
    expect(Buffer.from(a, 'base64')).toHaveLength(32)
  })

  it('reads public keys as 32 raw bytes in base64, and nothing else', () => {
    expect(publicKeyFrom(publicKeyText(fleet.privateKey))).not.toBeNull()
    expect(publicKeyFrom('')).toBeNull()
    expect(publicKeyFrom('not a key')).toBeNull()
    expect(publicKeyFrom(Buffer.alloc(31).toString('base64'))).toBeNull()
  })

  it('accepts a request the fleet signed for this site within five minutes', () => {
    const header = requestHeader(fleet.privateKey, origin, now)
    expect(verifiedRequest(header, origin, fleetPublic, now)).toBe(now)
    expect(verifiedRequest(header, `${origin}/`, fleetPublic, now + 1000)).toBe(now)
    expect(verifiedRequest(header, origin, fleetPublic, now + maxClockSkew)).toBe(now)
  })

  it('refuses old, future, other-site, other-key, tampered and missing requests', () => {
    const header = requestHeader(fleet.privateKey, origin, now)
    expect(verifiedRequest(header, origin, fleetPublic, now + maxClockSkew + 1)).toBeNull()
    expect(verifiedRequest(header, origin, fleetPublic, now - maxClockSkew - 1)).toBeNull()
    expect(verifiedRequest(header, 'https://other.example.com', fleetPublic, now)).toBeNull()
    const stranger = generateKeyPairSync('ed25519')
    expect(
      verifiedRequest(requestHeader(stranger.privateKey, origin, now), origin, fleetPublic, now),
    ).toBeNull()
    expect(
      verifiedRequest(header.replace(`t=${now}`, `t=${now + 1}`), origin, fleetPublic, now),
    ).toBeNull()
    expect(verifiedRequest(null, origin, fleetPublic, now)).toBeNull()
    expect(verifiedRequest(header, origin, null, now)).toBeNull()
    expect(verifiedRequest('Bearer abc', origin, fleetPublic, now)).toBeNull()
  })

  it('signs the answer so any change to it shows', () => {
    const key = siteKey('s'.repeat(48))
    const site = publicKeyFrom(publicKeyText(key))!
    const body = JSON.stringify({ version: '1.0.0', request: now })
    const signature = signBody(body, key)
    expect(verifyBody(body, signature, site)).toBe(true)
    expect(verifyBody(body.replace('1.0.0', '0.9.0'), signature, site)).toBe(false)
    expect(verifyBody(body, 'AAAA', site)).toBe(false)
  })
})
