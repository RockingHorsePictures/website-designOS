import { describe, expect, it, beforeAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  base32Decode,
  base32Encode,
  codeStep,
  currentStep,
  newTOTPSecret,
  otpauthURL,
  totp,
} from '../../src/lib/auth/totp'
import {
  markerCookie,
  markerValue,
  needsSecondFactor,
  newRecoveryCodes,
  seal,
  sessionVerified,
  unseal,
} from '../../src/lib/auth/two-factor'
import { safeReturnPath } from '../../src/lib/auth/return-path'
import { awaitingSecondStep, proxy } from '../../src/proxy'

beforeAll(() => {
  process.env.PAYLOAD_SECRET ||= 'unit-test-secret-not-for-production'
})

describe('authenticator codes (RFC 6238)', () => {
  // The RFC's own test vectors (HMAC-SHA1, eight digits).
  const secret = base32Encode(Buffer.from('12345678901234567890'))
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
  ])('at %i seconds the code is %s', (seconds, code) => {
    expect(totp(secret, Math.floor(seconds / 30), 8)).toBe(code)
  })

  it('encodes and decodes base32', () => {
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255])
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes)
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
    expect(base32Decode('mzxw 6ytb-oi')).toEqual(Buffer.from('foobar'))
    expect(() => base32Decode('not base32!')).toThrow()
  })

  it('makes 160-bit secrets', () => {
    const one = newTOTPSecret()
    expect(base32Decode(one)).toHaveLength(20)
    expect(newTOTPSecret()).not.toBe(one)
  })

  it('accepts the current code and one step either side, each only once', () => {
    const key = newTOTPSecret()
    const now = Date.now()
    const step = currentStep(now)
    expect(codeStep(key, totp(key, step), 0, now)).toBe(step)
    expect(codeStep(key, totp(key, step - 1), 0, now)).toBe(step - 1)
    expect(codeStep(key, totp(key, step + 1), 0, now)).toBe(step + 1)
    expect(codeStep(key, totp(key, step - 2), 0, now)).toBeNull()
    expect(codeStep(key, totp(key, step + 2), 0, now)).toBeNull()
    // Already used: that step, and anything before it.
    expect(codeStep(key, totp(key, step), step, now)).toBeNull()
    expect(codeStep(key, totp(key, step - 1), step - 1, now)).toBeNull()
    expect(codeStep(key, totp(key, step + 1), step, now)).toBe(step + 1)
    // Spaces are fine; anything else that is not six digits is not.
    const code = totp(key, step)
    expect(codeStep(key, `${code.slice(0, 3)} ${code.slice(3)}`, 0, now)).toBe(step)
    for (const typed of ['', '12345', '1234567', 'abcdef', `${code}0`])
      expect(codeStep(key, typed, 0, now)).toBeNull()
  })

  it('describes the secret for authenticator apps', () => {
    const url = new URL(otpauthURL('JBSWY3DPEHPK3PXP', 'ada@example.test', 'example.com'))
    expect(url.protocol).toBe('otpauth:')
    expect(url.host).toBe('totp')
    expect(decodeURIComponent(url.pathname)).toBe('/example.com:ada@example.test')
    expect(url.searchParams.get('secret')).toBe('JBSWY3DPEHPK3PXP')
    expect(url.searchParams.get('issuer')).toBe('example.com')
    expect(url.searchParams.get('period')).toBe('30')
  })
})

describe('two-step sign-in', () => {
  it('applies to people, not AI connection accounts', () => {
    expect(needsSecondFactor({ id: 1, collection: 'users', role: 'editor' })).toBe(true)
    expect(needsSecondFactor({ id: 1, collection: 'users', role: 'admin' })).toBe(true)
    expect(needsSecondFactor({ id: 1, collection: 'users', role: 'ai' })).toBe(false)
    expect(needsSecondFactor(null)).toBe(false)
  })

  it('stores secrets encrypted, and refuses tampered ones', () => {
    const sealed = seal('JBSWY3DPEHPK3PXP')
    expect(sealed).not.toContain('JBSWY3DPEHPK3PXP')
    expect(seal('JBSWY3DPEHPK3PXP')).not.toBe(sealed)
    expect(unseal(sealed)).toBe('JBSWY3DPEHPK3PXP')
    const parts = sealed.split('.')
    parts[2] = Buffer.from('tampered').toString('base64url')
    expect(() => unseal(parts.join('.'))).toThrow()
    expect(() => unseal('plain-text')).toThrow()
  })

  it('makes ten distinct one-time recovery codes, stored only as hashes', () => {
    const { codes, hashes } = newRecoveryCodes()
    expect(codes).toHaveLength(10)
    expect(new Set(codes).size).toBe(10)
    for (const code of codes) expect(code).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/)
    for (const hash of hashes) expect(codes.join()).not.toContain(hash)
  })

  it('marks only the session (and account) that completed the second step', () => {
    const person = { id: 7, collection: 'users', role: 'editor', _sid: 'session-a' }
    const withMarker = (value: string) => new Headers({ cookie: `x=1; designos-2fa=${value}` })
    expect(sessionVerified(withMarker(markerValue('session-a', 7)), person)).toBe(true)
    expect(sessionVerified(withMarker(markerValue('session-b', 7)), person)).toBe(false)
    expect(sessionVerified(withMarker(markerValue('session-a', 8)), person)).toBe(false)
    expect(sessionVerified(withMarker('session-a.forged'), person)).toBe(false)
    expect(sessionVerified(new Headers(), person)).toBe(false)
    expect(
      sessionVerified(withMarker(markerValue('session-a', 7)), { ...person, _sid: undefined }),
    ).toBe(false)
    expect(markerCookie('session-a', 7)).toMatch(
      /^designos-2fa=session-a\..+; Path=\/; HttpOnly; SameSite=Lax/,
    )
  })

  it('returns only to paths on this site', () => {
    expect(safeReturnPath('/admin/collections/pages?x=1')).toBe('/admin/collections/pages?x=1')
    for (const bad of [
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      'javascript:x',
      '',
      undefined,
      '/a\nb',
    ])
      expect(safeReturnPath(bad)).toBe('/admin')
    expect(safeReturnPath(['/editor/3', '/x'])).toBe('/editor/3')
  })
})

describe('the proxy sends sessions awaiting a code to /two-factor', () => {
  const token = (sid: string) =>
    ['e30', Buffer.from(JSON.stringify({ id: 1, sid })).toString('base64url'), 'sig'].join('.')
  const request = (path: string, cookie = '') =>
    new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} })

  it('only when a session has no marker for its own ID', () => {
    expect(awaitingSecondStep(request('/admin'))).toBe(false)
    expect(awaitingSecondStep(request('/admin', `payload-token=${token('a')}`))).toBe(true)
    expect(
      awaitingSecondStep(request('/admin', `payload-token=${token('a')}; designos-2fa=a.sig`)),
    ).toBe(false)
    expect(
      awaitingSecondStep(request('/admin', `payload-token=${token('b')}; designos-2fa=a.sig`)),
    ).toBe(true)
    expect(awaitingSecondStep(request('/admin', 'payload-token=garbage'))).toBe(false)
  })

  it('from staff pages, not from sign-in pages, the website or the API', async () => {
    // The proxy's Coming soon check (src/proxy.ts): a release is Live.
    vi.stubGlobal('fetch', async () => Response.json({ live: true }))
    const cookie = `payload-token=${token('a')}`
    for (const path of [
      '/admin',
      '/admin/collections/pages',
      '/editor/4',
      '/preview',
      '/workspace-preview/about',
    ]) {
      const response = await proxy(request(path, cookie))
      expect(response.status, path).toBe(303)
      const location = new URL(response.headers.get('location')!)
      expect(location.pathname).toBe('/two-factor')
      expect(location.searchParams.get('next')).toBe(path)
    }
    for (const path of [
      '/admin/login',
      '/admin/logout',
      '/admin/forgot',
      '/',
      '/about',
      '/api/users/me',
      '/two-factor',
    ])
      expect((await proxy(request(path, cookie))).status, path).not.toBe(303)
  })
})
