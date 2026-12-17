import { hkdfSync } from 'node:crypto'

// One key per purpose, derived from the site secret with HKDF, so a key used for one job (page
// passwords, Google sign-in state, sealing the AI key during connection…) says nothing about
// another or about PAYLOAD_SECRET itself.
//
// The secret may live in the site's database (src/lib/site-secret.ts), loaded with the CMS
// configuration: code that signs must run after cms() (every route that signs loads it first).
export function purposeKey(purpose: string) {
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) throw new Error('PAYLOAD_SECRET is not set.')
  return derive(secret, purpose)
}
const derive = (secret: string, purpose: string) =>
  Buffer.from(hkdfSync('sha256', secret, 'designos', purpose, 32))

// Keys for reading what the site stored with an earlier secret, current first. Only two-step
// sign-in keeps such data (sealed authenticator secrets and keyed recovery codes), so it must
// outlive a rotation: everything signed (sessions, cookies, links) is meant to stop working, but
// nobody should be locked out. Earlier secrets are only ever read with, never signed with:
// - PAYLOAD_SECRET_PREVIOUS, which the owner sets when rotating an explicit secret;
// - DESIGNOS_EARLIER_SECRETS, a JSON list set by src/lib/site-secret.ts: the stored previous
//   secret, and in a code preview the live site's own (its data was sealed with it).
// docs/OPERATIONS.md#secrets.
export function readKeys(purpose: string) {
  const current = process.env.PAYLOAD_SECRET
  if (!current) throw new Error('PAYLOAD_SECRET is not set.')
  const secrets = new Set([current])
  if (process.env.PAYLOAD_SECRET_PREVIOUS) secrets.add(process.env.PAYLOAD_SECRET_PREVIOUS)
  for (const secret of earlierSecrets()) secrets.add(secret)
  return [...secrets].map((secret) => derive(secret, purpose))
}
function earlierSecrets(): string[] {
  try {
    const list = JSON.parse(process.env.DESIGNOS_EARLIER_SECRETS || '[]')
    return Array.isArray(list) ? list.filter((s) => typeof s === 'string' && s.length >= 32) : []
  } catch {
    return []
  }
}
