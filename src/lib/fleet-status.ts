import {
  createPrivateKey,
  createPublicKey,
  hkdfSync,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto'

// The signed status a site gives the fleet (docs/OPERATIONS.md#fleet): its Design OS version,
// deployment, database, migrations and latest health check.
//
// Both directions are signed with Ed25519, so only public keys are shared:
//  - The fleet signs each request with its private key. Sites hold the fleet's public key
//    (DESIGNOS_FLEET_PUBLIC_KEY); without it, or without a valid signature, a site answers only
//    whether it is up.
//  - The site signs each answer with a key derived from its own signing secret, so nothing new
//    needs storing. Its public key is in every answer and on Settings, for the fleet's list of
//    sites. Rotating the site secret changes it.
// A request is accepted for five minutes and the answer repeats the request's time, so neither an
// old request nor an old answer can be replayed.

export const statusPath = '/api/status'
export const maxClockSkew = 5 * 60_000

// PKCS#8 and SPKI prefixes for a raw 32-byte Ed25519 key.
const pkcs8Prefix = Buffer.from('302e020100300506032b657004220420', 'hex')
const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')

export function siteKey(secret: string): KeyObject {
  const seed = Buffer.from(hkdfSync('sha256', secret, 'designos', 'fleet-status-key', 32))
  return createPrivateKey({ key: Buffer.concat([pkcs8Prefix, seed]), format: 'der', type: 'pkcs8' })
}

export function publicKeyText(key: KeyObject): string {
  const der = createPublicKey(key).export({ format: 'der', type: 'spki' })
  return der.subarray(spkiPrefix.length).toString('base64')
}

export function publicKeyFrom(text: string): KeyObject | null {
  try {
    const raw = Buffer.from(text.trim(), 'base64')
    if (raw.length !== 32) return null
    return createPublicKey({ key: Buffer.concat([spkiPrefix, raw]), format: 'der', type: 'spki' })
  } catch {
    return null
  }
}

// What the fleet signs: the site's origin and the time, in milliseconds.
export const requestMessage = (origin: string, time: number) =>
  `designos-status\n${new URL(origin).origin}\n${time}`

// "DesignOS-Fleet t=<ms>, sig=<base64>"
export function requestHeader(privateKey: KeyObject, origin: string, time = Date.now()) {
  const signature = sign(null, Buffer.from(requestMessage(origin, time)), privateKey)
  return `DesignOS-Fleet t=${time}, sig=${signature.toString('base64')}`
}

// The request's time when the fleet signed it within the last five minutes, otherwise null.
export function verifiedRequest(
  header: string | null,
  origin: string,
  fleetKey: KeyObject | null,
  now = Date.now(),
): number | null {
  if (!header || !fleetKey) return null
  const match = /^DesignOS-Fleet t=(\d{1,15}), sig=([A-Za-z0-9+/=]{1,200})$/.exec(header.trim())
  if (!match) return null
  const time = Number(match[1])
  if (Math.abs(now - time) > maxClockSkew) return null
  try {
    const ok = verify(
      null,
      Buffer.from(requestMessage(origin, time)),
      fleetKey,
      Buffer.from(match[2], 'base64'),
    )
    return ok ? time : null
  } catch {
    return null
  }
}

// The answer's signature covers its exact bytes.
export const signBody = (body: string, key: KeyObject) =>
  sign(null, Buffer.from(body), key).toString('base64')

export function verifyBody(body: string, signature: string, publicKey: KeyObject) {
  try {
    return verify(null, Buffer.from(body), publicKey, Buffer.from(signature, 'base64'))
  } catch {
    return false
  }
}

export type FleetStatus = {
  format: 'design-os-status-v1'
  site: string
  // The fleet's request time, repeated so an old answer cannot be replayed.
  request: number
  checkedAt: string
  version: string
  environment: string
  commit: string | null
  deployment: string | null
  database: { ok: boolean; ms: number | null }
  migrations: { applied: number; pending: string[] } | null
  live: boolean
  health: {
    at: string
    score: number
    counts: { blocker: number; warning: number; recommendation: number }
  } | null
  // The last good nightly backup, and why backups are off or the latest failed (null when fine).
  backup: { at: string | null; problem: string | null }
  publicKey: string
}
