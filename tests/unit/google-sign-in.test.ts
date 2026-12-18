import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload } from 'jose'
import {
  beginGoogleSignIn,
  finishGoogleSignIn,
  safeNext,
  SignInError,
} from '../../src/lib/auth/google'

// Google sign-in (src/lib/auth/google.ts) against a stand-in Google: our own signing key published
// as a JWKS, and a token endpoint that returns whatever ID token each test gives it. Checks the
// state, PKCE, nonce, issuer, audience, signature, expiry, `email_verified` and `hd`.
const clientID = 'client-123.apps.googleusercontent.com'
const origin = 'https://site.example'
let google: Awaited<ReturnType<typeof generateKeyPair>>
let stranger: Awaited<ReturnType<typeof generateKeyPair>>
let keys: ReturnType<typeof createLocalJWKSet>

beforeEach(async () => {
  vi.stubEnv('PAYLOAD_SECRET', 'test-secret-for-google-sign-in-0000000000')
  vi.stubEnv('GOOGLE_CLIENT_ID', clientID)
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('GOOGLE_ALLOWED_DOMAIN', '')
  google = await generateKeyPair('RS256')
  stranger = await generateKeyPair('RS256')
  keys = createLocalJWKSet({
    keys: [{ ...(await exportJWK(google.publicKey)), kid: 'google', alg: 'RS256', use: 'sig' }],
  })
})
afterEach(() => vi.unstubAllEnvs())

// Starts a sign-in, then returns what Google would send back, with an ID token built from `claims`.
async function signIn(
  claims: (start: { nonce: string }) => JWTPayload,
  options: {
    sign?: (token: SignJWT) => Promise<string>
    state?: (state: string) => string
    cookie?: (cookie: string) => string
    tokenResponse?: (token: string) => Response
  } = {},
) {
  const started = beginGoogleSignIn('/admin/collections/pages', origin)
  const url = new URL(started.url)
  const state = url.searchParams.get('state')!
  const nonce = url.searchParams.get('nonce')!
  const cookie = started.cookie.split(';')[0]
  const token = await (
    options.sign ??
    ((t) => t.setProtectedHeader({ alg: 'RS256', kid: 'google' }).sign(google.privateKey))
  )(
    (() => {
      const body = claims({ nonce })
      const unsigned = new SignJWT({ ...body }).setIssuedAt()
      // A test's own expiry stays; otherwise five minutes, as Google gives.
      return body.exp ? unsigned : unsigned.setExpirationTime('5m')
    })(),
  )
  const exchanged: URLSearchParams[] = []
  const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    exchanged.push(new URLSearchParams(String(init?.body)))
    return options.tokenResponse?.(token) ?? Response.json({ id_token: token })
  }) as unknown as typeof globalThis.fetch
  const back = new URL(`${origin}/api/auth/google/callback`)
  back.searchParams.set('code', 'auth-code')
  back.searchParams.set('state', options.state ? options.state(state) : state)
  const request = new Request(back, {
    headers: { cookie: options.cookie ? options.cookie(cookie) : cookie },
  })
  return {
    result: finishGoogleSignIn(request, { fetch, keys }),
    fetch,
    exchanged,
    started: url,
  }
}
const person = ({ nonce }: { nonce: string }): JWTPayload => ({
  iss: 'https://accounts.google.com',
  aud: clientID,
  sub: '1234567890',
  email: 'Ada@Example.com',
  email_verified: true,
  name: 'Ada',
  nonce,
})

describe('Google sign-in', () => {
  it('signs in a verified Google account, with PKCE and the right redirect', async () => {
    const { result, exchanged, started } = await signIn(person)
    expect(await result).toEqual({
      sub: '1234567890',
      email: 'ada@example.com',
      name: 'Ada',
      next: '/admin/collections/pages',
    })
    expect(started.searchParams.get('code_challenge_method')).toBe('S256')
    expect(started.searchParams.get('redirect_uri')).toBe(`${origin}/api/auth/google/callback`)
    const body = exchanged[0]
    expect(body.get('redirect_uri')).toBe(`${origin}/api/auth/google/callback`)
    expect(createHash('sha256').update(body.get('code_verifier')!).digest('base64url')).toBe(
      started.searchParams.get('code_challenge'),
    )
  })

  it('refuses a state that does not match, before asking Google for a token', async () => {
    const { result, fetch } = await signIn(person, { state: (s) => `${s}x` })
    await expect(result).rejects.toThrow(SignInError)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses a missing, forged or changed sign-in cookie', async () => {
    for (const cookie of [
      () => '',
      (c: string) => c.replace(/\.[^.]+$/, '.forged'),
      // Changing where to go afterwards breaks the signature.
      (c: string) => {
        const [name, rest] = c.split('=')
        const [value, signature] = rest.split('.')
        const pending = JSON.parse(Buffer.from(value, 'base64url').toString())
        const changed = Buffer.from(JSON.stringify({ ...pending, next: '//evil.example' }))
        return `${name}=${changed.toString('base64url')}.${signature}`
      },
    ]) {
      const { result, fetch } = await signIn(person, { cookie })
      await expect(result).rejects.toThrow(/expired/)
      expect(fetch).not.toHaveBeenCalled()
    }
  })

  it('refuses a sign-in started more than 10 minutes ago', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const started = beginGoogleSignIn('/admin', origin)
      vi.setSystemTime(Date.now() + 11 * 60 * 1000)
      const url = new URL(`${origin}/api/auth/google/callback`)
      url.searchParams.set('state', new URL(started.url).searchParams.get('state')!)
      const request = new Request(url, { headers: { cookie: started.cookie.split(';')[0] } })
      await expect(finishGoogleSignIn(request, { keys })).rejects.toThrow(/expired/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuses a token for another sign-in (nonce)', async () => {
    const { result } = await signIn((start) => ({ ...person(start), nonce: 'someone-elses' }))
    await expect(result).rejects.toThrow(SignInError)
  })

  it('refuses an unverified email address', async () => {
    for (const email_verified of [false, 'true', undefined])
      await expect(
        (await signIn((start) => ({ ...person(start), email_verified }))).result,
      ).rejects.toThrow(/not verified/)
  })

  it('refuses a token for another app, from another issuer, expired, or not signed by Google', async () => {
    const hs256 = new TextEncoder().encode(JSON.stringify(await exportJWK(google.publicKey)))
    const variants: Parameters<typeof signIn>[] = [
      [(start) => ({ ...person(start), aud: 'another-app' })],
      [(start) => ({ ...person(start), iss: 'https://evil.example' })],
      [(start) => ({ ...person(start), exp: Math.floor(Date.now() / 1000) - 60 })],
      [
        person,
        {
          sign: (t) =>
            t.setProtectedHeader({ alg: 'RS256', kid: 'google' }).sign(stranger.privateKey),
        },
      ],
      // A shared-secret token keyed with the public key's text: only RS256 from Google counts.
      [person, { sign: (t) => t.setProtectedHeader({ alg: 'HS256', kid: 'google' }).sign(hs256) }],
      // An unsigned token.
      [
        person,
        {
          sign: async (t) => {
            const [, body] = (
              await t.setProtectedHeader({ alg: 'RS256' }).sign(google.privateKey)
            ).split('.')
            return `${Buffer.from('{"alg":"none"}').toString('base64url')}.${body}.`
          },
        },
      ],
    ]
    for (const variant of variants)
      await expect((await signIn(...variant)).result).rejects.toThrow()
  })

  it('accepts only the allowed Google Workspace domain when one is set', async () => {
    vi.stubEnv('GOOGLE_ALLOWED_DOMAIN', 'example.com')
    const ok = await signIn((start) => ({ ...person(start), hd: 'example.com' }))
    await expect(ok.result).resolves.toMatchObject({ email: 'ada@example.com' })
    expect(ok.started.searchParams.get('hd')).toBe('example.com')
    for (const hd of ['other.example', undefined])
      await expect((await signIn((start) => ({ ...person(start), hd }))).result).rejects.toThrow(
        /example\.com account/,
      )
  })

  it('reports a cancelled sign-in or a refused token exchange', async () => {
    const refused = await signIn(person, {
      tokenResponse: () => Response.json({ error: 'invalid_grant' }, { status: 400 }),
    })
    await expect(refused.result).rejects.toThrow(/did not confirm/)
    const started = beginGoogleSignIn('/admin', origin)
    const url = new URL(`${origin}/api/auth/google/callback`)
    url.searchParams.set('error', 'access_denied')
    const request = new Request(url, { headers: { cookie: started.cookie.split(';')[0] } })
    await expect(finishGoogleSignIn(request, { keys })).rejects.toThrow(/cancelled/)
  })

  it('only ever returns to a page on this site', () => {
    for (const next of ['//evil.example', '/\\evil.example', 'https://evil.example', '/a b', 42])
      expect(safeNext(next)).toBe('/admin')
    expect(safeNext('/admin/collections/pages?x=1')).toBe('/admin/collections/pages?x=1')
  })
})
