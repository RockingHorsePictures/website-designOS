// security.txt (RFC 9116): how to report a security problem with a site. Served at
// /.well-known/security.txt (src/app/.well-known/security.txt/route.ts).
export function securityTxt(contact: string, origin: string, now = Date.now()) {
  const value = contact.trim()
  if (!value) return null
  const uri = /^https:\/\//i.test(value) ? value : `mailto:${value.replace(/^mailto:/i, '')}`
  // Generated on request, so it never goes stale; RFC 9116 asks for less than a year ahead.
  const expires = new Date(now + 180 * 86_400_000)
  expires.setUTCHours(0, 0, 0, 0)
  return [
    `Contact: ${uri}`,
    `Expires: ${expires.toISOString()}`,
    'Preferred-Languages: en',
    `Canonical: ${origin}/.well-known/security.txt`,
    '',
  ].join('\n')
}
