import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { createLocalReq, type Payload } from 'payload'
import { purposeKey, readKeys } from '../keys'
import { siteOrigin } from '../urls'
import { base32Encode, codeStep, newTOTPSecret, otpauthURL } from './totp'

// Two-step sign-in. Every person who signs in with a password also enters a code from an
// authenticator app (or a one-time recovery code). Until then Payload's session exists but counts
// for nothing: requireSecondFactor() makes Payload's session check ignore it, and src/proxy.ts
// sends the browser to /two-factor. Google sign-in carries Google's own two-step check and is
// marked verified at once. AI connection accounts are machines with their own keys and limits.

export const secondFactorCookieName = 'designos-2fa'

type Person = { id: number | string; collection?: string; role?: string | null; _sid?: string }

export const needsSecondFactor = (user: Person | null | undefined) =>
  Boolean(user) && user!.collection === 'users' && user!.role !== 'ai'

// Secrets are stored encrypted, with a key derived from the site secret.
export function seal(text: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', purposeKey('two-factor-secret'), iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return ['v1', iv, body, cipher.getAuthTag()]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.')
}

// Opens a sealed secret with the current key, or one kept from before the site secret was rotated
// (src/lib/keys.ts readKeys). `stale` means it should be sealed again with the current key. Null
// when no key opens it.
export function openSealed(sealed: string): { text: string; stale: boolean } | null {
  const [version, iv, body, tag] = sealed.split('.')
  if (version !== 'v1' || !iv || !body || !tag) return null
  const keys = readKeys('two-factor-secret')
  for (const [i, key] of keys.entries()) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
      decipher.setAuthTag(Buffer.from(tag, 'base64url'))
      const text = Buffer.concat([
        decipher.update(Buffer.from(body, 'base64url')),
        decipher.final(),
      ]).toString('utf8')
      return { text, stale: i > 0 }
    } catch {
      // Not this key.
    }
  }
  return null
}

export function unseal(sealed: string) {
  const opened = openSealed(sealed)
  if (!opened) throw new Error('Unreadable two-step secret.')
  return opened.text
}

// The session marker: a cookie naming the Payload session (sid) that completed the second step,
// signed so it cannot be made for another session or account.
const markerSignature = (sid: string, userID: number | string) =>
  createHmac('sha256', purposeKey('two-factor-session'))
    .update(`${userID}:${sid}`)
    .digest('base64url')

export const markerValue = (sid: string, userID: number | string) =>
  `${sid}.${markerSignature(sid, userID)}`

function cookieValue(headers: Headers, name: string) {
  for (const part of (headers.get('cookie') || '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=')
  }
  return null
}

export function sessionVerified(headers: Headers, user: Person) {
  if (!user._sid) return false
  const value = cookieValue(headers, secondFactorCookieName)
  const expected = markerValue(user._sid, user.id)
  return (
    typeof value === 'string' &&
    value.length === expected.length &&
    timingSafeEqual(Buffer.from(value), Buffer.from(expected))
  )
}

const secure = () => process.env.SITE_ENV !== 'local'
export const markerCookie = (sid: string, userID: number | string) =>
  `${secondFactorCookieName}=${markerValue(sid, userID)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}${secure() ? '; Secure' : ''}`
export const clearMarkerCookie = () =>
  `${secondFactorCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure() ? '; Secure' : ''}`

// Makes Payload's session check (cookie or bearer token) ignore a person's session until it has
// completed the second step. Installed from the Payload config's onInit. Fails loudly if a Payload
// update renames the strategy: better no sign-in than one without the second step.
// Payload's own check is kept on the strategy itself (`designosUnchecked`), for the second-step
// endpoints: in development the Payload instance outlives a hot reload of this module, so a
// module-level map would come back empty while the strategy stays wrapped.
type Strategy = Payload['authStrategies'][number] & {
  designosSecondFactor?: boolean
  designosUnchecked?: Payload['authStrategies'][number]['authenticate']
}

export function requireSecondFactor(payload: Payload) {
  const strategy = (payload.authStrategies as Strategy[]).find((s) => s.name === 'local-jwt')
  if (!strategy) throw new Error('Payload sign-in strategy not found: two-step sign-in cannot run.')
  if (strategy.designosSecondFactor) return
  const authenticate = strategy.authenticate
  strategy.designosUnchecked = authenticate
  strategy.authenticate = async (args) => {
    const result = await authenticate(args)
    const user = result.user as Person | null
    if (user && needsSecondFactor(user) && !sessionVerified(args.headers, user))
      return { user: null }
    return result
  }
  strategy.designosSecondFactor = true
}

// The person a request's session belongs to, whether or not it has completed the second step.
// Only the two-step pages and endpoints use this.
export async function signedInPerson(payload: Payload, headers: Headers) {
  const strategy = (payload.authStrategies as Strategy[]).find((s) => s.name === 'local-jwt')
  const authenticate = strategy?.designosUnchecked || strategy?.authenticate
  if (!authenticate) return null
  const req = await createLocalReq({}, payload)
  const { user } = await authenticate({ headers, payload, req, strategyName: 'local-jwt' })
  return (user as (Person & { email?: string; name?: string }) | null) || null
}

type Stored = {
  id: number | string
  email?: string
  totpSecret?: string | null
  totpPending?: string | null
  totpLastStep?: number | null
  totpEnabledAt?: string | null
}
const stored = async (payload: Payload, id: number | string) =>
  (await payload.db.findOne({
    collection: 'users',
    where: { id: { equals: id } },
  })) as Stored | null

const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle

export async function enrolled(payload: Payload, id: number | string) {
  return Boolean((await stored(payload, id))?.totpEnabledAt)
}

// The secret to scan while setting up. It is kept (encrypted) until the first code confirms it,
// so reloading the page shows the same one.
export async function setupDetails(payload: Payload, id: number | string) {
  let user = await stored(payload, id)
  if (!user || user.totpEnabledAt) return null
  // Started before the site secret changed and no key opens it: start again (nothing was set up).
  if (user.totpPending && !openSealed(user.totpPending)) {
    await db(payload).execute(
      sql`UPDATE users SET totp_pending = NULL WHERE id = ${id} AND totp_pending = ${user.totpPending}`,
    )
    user = await stored(payload, id)
  }
  if (!user?.totpPending) {
    await db(payload).execute(
      sql`UPDATE users SET totp_pending = ${seal(newTOTPSecret())} WHERE id = ${id} AND totp_pending IS NULL`,
    )
    user = await stored(payload, id)
  }
  const secret = unseal(user!.totpPending!)
  return { secret, url: otpauthURL(secret, user!.email || '', new URL(siteOrigin()).host) }
}

// One-time recovery codes: ten of them, shown once, stored only as keyed hashes.
const normalizeRecovery = (code: string) => code.toUpperCase().replace(/[^A-Z2-7]/g, '')
const recoveryHash = (code: string, key = purposeKey('two-factor-recovery')) =>
  createHmac('sha256', key).update(normalizeRecovery(code)).digest('base64url')
// The hashes a code may be stored under: made with the current key or one kept from before a
// rotation (src/lib/keys.ts readKeys).
const recoveryHashes = (code: string) =>
  readKeys('two-factor-recovery').map((key) => recoveryHash(code, key))

export function newRecoveryCodes() {
  const codes = Array.from({ length: 10 }, () => {
    const text = base32Encode(randomBytes(7)).slice(0, 10).toLowerCase()
    return `${text.slice(0, 5)}-${text.slice(5)}`
  })
  return { codes, hashes: codes.map((code) => recoveryHash(code)) }
}

export async function replaceRecoveryCodes(payload: Payload, id: number | string) {
  const { codes, hashes } = newRecoveryCodes()
  await db(payload).execute(
    sql`UPDATE users SET totp_recovery_codes = ${JSON.stringify(hashes)}::jsonb WHERE id = ${id} AND totp_enabled_at IS NOT NULL`,
  )
  return codes
}

const wrong = {
  ok: false as const,
  status: 400,
  error: 'That code is not right. Try the newest one.',
}
// The site secret changed and the earlier one was not kept (docs/OPERATIONS.md#secrets).
const unreadable = {
  ok: false as const,
  status: 409,
  error:
    'Your two-step sign-in can’t be checked since the site’s secret was changed. Ask an administrator to reset your two-step sign-in.',
}

// Checks a code (or a recovery code) for a person's session. Each code and recovery code counts
// once: the database update that accepts it is also the check that nobody used it first.
export async function checkSecondFactor(
  payload: Payload,
  id: number | string,
  input: { code?: unknown; recoveryCode?: unknown },
): Promise<{ ok: true; recoveryCodes?: string[] } | { ok: false; status: number; error: string }> {
  const user = await stored(payload, id)
  if (!user) return { ok: false, status: 401, error: 'Sign in again.' }
  const code = typeof input.code === 'string' ? input.code : ''
  if (user.totpEnabledAt && user.totpSecret) {
    if (typeof input.recoveryCode === 'string' && input.recoveryCode.trim()) {
      const hashes = sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(recoveryHashes(input.recoveryCode))}::jsonb))`
      const { rows } = await db(payload).execute(
        sql`UPDATE users SET totp_recovery_codes = totp_recovery_codes - ${hashes}
            WHERE id = ${id} AND totp_recovery_codes ?| ${hashes} RETURNING id`,
      )
      return rows.length
        ? { ok: true }
        : { ok: false, status: 400, error: 'That recovery code is not right or was used before.' }
    }
    const secret = openSealed(user.totpSecret)
    if (!secret) return unreadable
    const step = codeStep(secret.text, code, user.totpLastStep ?? 0)
    if (step === null) return wrong
    // Sealed before the site secret was rotated: seal it again with the current key.
    const resealed = secret.stale ? seal(secret.text) : user.totpSecret
    const { rows } = await db(payload).execute(
      sql`UPDATE users SET totp_last_step = ${step}, totp_secret = ${resealed}
          WHERE id = ${id} AND totp_secret = ${user.totpSecret}
            AND (totp_last_step IS NULL OR totp_last_step < ${step}) RETURNING id`,
    )
    return rows.length ? { ok: true } : wrong
  }
  const pending = user.totpPending && openSealed(user.totpPending)
  if (!pending) return { ok: false, status: 400, error: 'Reload the page to start setting up.' }
  const step = codeStep(pending.text, code)
  if (step === null) return wrong
  const { codes, hashes } = newRecoveryCodes()
  const { rows } = await db(payload).execute(
    sql`UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_enabled_at = now(),
          totp_last_step = ${step}, totp_recovery_codes = ${JSON.stringify(hashes)}::jsonb
        WHERE id = ${id} AND totp_enabled_at IS NULL AND totp_pending = ${user.totpPending} RETURNING id`,
  )
  return rows.length
    ? { ok: true, recoveryCodes: codes }
    : { ok: false, status: 409, error: 'Two-step sign-in was set up elsewhere. Reload the page.' }
}

// An administrator's reset (a lost phone): the person sets up again at their next sign-in, and
// every session they have now ends.
export async function resetSecondFactor(payload: Payload, id: number | string) {
  await db(payload).execute(
    sql`UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL,
          totp_enabled_at = NULL, totp_recovery_codes = NULL WHERE id = ${id}`,
  )
  await db(payload).execute(sql`DELETE FROM users_sessions WHERE _parent_id = ${id}`)
}

// Ends one session (signing out before the second step).
export async function endSession(payload: Payload, id: number | string, sid: string) {
  await db(payload).execute(
    sql`DELETE FROM users_sessions WHERE _parent_id = ${id} AND id = ${sid}`,
  )
}
