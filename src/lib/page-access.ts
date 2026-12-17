// Hosted defaults must apply before configuration is read.
import './env'
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { purposeKey } from './keys'

// Password-protected pages. Passwords are stored as salted scrypt hashes; a visitor who enters
// the right one gets an HttpOnly cookie bound to that page and hash (changing the password
// signs everyone out of it).
export const hashed = (v: unknown) => typeof v === 'string' && v.startsWith('scrypt$')
export function hashPagePassword(password: string) {
  const salt = randomBytes(16).toString('base64url')
  return `scrypt$${salt}$${scryptSync(password, salt, 32).toString('base64url')}`
}
export function checkPagePassword(password: string, stored: unknown) {
  if (!hashed(stored)) return false
  const [, salt, hash] = String(stored).split('$')
  const expected = Buffer.from(hash, 'base64url')
  const actual = scryptSync(password, salt, expected.length)
  return timingSafeEqual(actual, expected)
}
export const accessCookie = (id: number | string) => `designos-page-${id}`
const sign = (id: number | string, stored: unknown, expires: number) =>
  createHmac('sha256', purposeKey('page-password'))
    .update(`${id}|${stored}|${expires}`)
    .digest('base64url')
// Access lasts 12 hours; the expiry is signed into the token, not just the cookie.
export function accessToken(id: number | string, stored: unknown, now = Date.now()) {
  const expires = now + 12 * 3600 * 1000
  return `${expires}.${sign(id, stored, expires)}`
}
export function hasPageAccess(
  doc: { id: number | string; pagePassword?: unknown },
  cookie: string | undefined,
) {
  if (!cookie || !hashed(doc.pagePassword)) return false
  const [expires, signature] = cookie.split('.')
  if (!signature || !(Number(expires) > Date.now())) return false
  const expected = Buffer.from(sign(doc.id, doc.pagePassword, Number(expires)))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

// Where the page-password form returns to, and which release it checks: the address the visitor
// came from (keeps /preview and language prefixes), but only on this site. The path is set on this
// site's own address, so a Referer such as "https://site//elsewhere" stays a path here.
export function pageAccessReturn(request: Request, back: string) {
  const here = new URL(request.url)
  const header = request.headers.get('referer') || ''
  const from = URL.canParse(header) ? new URL(header) : null
  const referer = from?.origin === here.origin ? from.pathname : null
  // `back` is the form's own address, Preview channel and language included; it is used when the
  // browser sends no Referer.
  const target = /^\/(?!\/)[^\s\\]*$/.test(back) ? new URL(back, here).pathname : '/'
  const channel: 'live' | 'preview' = /^\/(workspace-)?preview(\/|$)/.test(
    referer ?? (from ? '' : target),
  )
    ? 'preview'
    : 'live'
  const returnTo = new URL(here)
  returnTo.search = ''
  returnTo.hash = ''
  returnTo.pathname = referer && !referer.startsWith('/api/') ? referer : target
  return { channel, returnTo }
}
