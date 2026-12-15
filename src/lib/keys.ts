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
  return Buffer.from(hkdfSync('sha256', secret, 'designos', purpose, 32))
}
