// The live AI connection's key lasts 90 days (the owner's decision of 2026-12-15). From 14 days
// before, administrators are reminded (Overview, and one email when the AI next uses the key),
// and any administrator renews it with one click: the same key, another 90 days. An expired
// key stops signing in until it is renewed (src/cms/auth/api-key-guard.ts).

export const keyDays = 90
export const remindDays = 14
const day = 24 * 60 * 60 * 1000

export const newKeyExpiry = (now = new Date()) => new Date(now.getTime() + keyDays * day)

// A key without an expiry date counts as expired (fail closed): every key gets one when it is
// approved, and the update that introduced expiry gave existing keys 90 days.
export function keyExpiry(expiresAt: string | Date | null | undefined, now = new Date()) {
  if (!expiresAt) return { expiresAt: null, expired: true, renewSoon: false, daysLeft: 0 }
  const at = new Date(expiresAt)
  const left = at.getTime() - now.getTime()
  return {
    expiresAt: at.toISOString(),
    expired: left <= 0,
    renewSoon: left > 0 && left <= remindDays * day,
    daysLeft: left > 0 ? Math.ceil(left / day) : 0,
  }
}

export const keyExpired = (expiresAt: string | Date | null | undefined, now = new Date()) =>
  keyExpiry(expiresAt, now).expired
