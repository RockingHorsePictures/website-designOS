import { createHash } from 'node:crypto'

// Whether a password appears in known data breaches, from Have I Been Pwned's Pwned Passwords range
// API (k-anonymity): only the first five characters of the password's SHA-1 hash leave the server,
// and the answer lists every breached hash sharing them, padded with decoys so its size reveals
// nothing. The password itself never leaves.
//
// PWNED_PASSWORDS_URL points elsewhere for tests. If the service cannot be reached, the answer is
// null and the password is allowed (the owner's choice), so sign-up never depends on it.

const endpoint = () =>
  (process.env.PWNED_PASSWORDS_URL || 'https://api.pwnedpasswords.com').replace(/\/+$/, '')

export const sha1Hex = (password: string) =>
  createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase()

// The breach count for `suffix` in a range response ("SUFFIX:COUNT" lines; decoys count 0).
export function breachCount(body: string, suffix: string) {
  for (const line of body.split(/\r?\n/)) {
    const [hash, count] = line.trim().split(':')
    if (hash?.toUpperCase() === suffix) return Number(count) || 0
  }
  return 0
}

export async function timesBreached(password: string): Promise<number | null> {
  const hash = sha1Hex(password)
  try {
    const response = await fetch(`${endpoint()}/range/${hash.slice(0, 5)}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'website-password-check' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) return null
    return breachCount(await response.text(), hash.slice(5))
  } catch {
    return null
  }
}

export const breachedMessage =
  'This password has appeared in a data breach, so attackers try it early. Choose a different one (a password manager can make one).'
