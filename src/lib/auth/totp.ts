import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// Time-based one-time codes (RFC 6238) as authenticator apps make them: HMAC-SHA1, six digits,
// a new code every 30 seconds. Dependency-free so tests can make codes the same way.

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const stepSeconds = 30

export function base32Encode(bytes: Uint8Array) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(text: string) {
  const clean = text.toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of clean) {
    const index = alphabet.indexOf(char)
    if (index < 0) throw new Error('Invalid base32 text.')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

// 160 random bits, the size RFC 4226 recommends.
export const newTOTPSecret = () => base32Encode(randomBytes(20))

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / stepSeconds)

export function totp(secret: string, step: number, digits = 6) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = mac[mac.length - 1] & 15
  const number = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits
  return String(number).padStart(digits, '0')
}

// The step a code belongs to, allowing one step either side for clock drift, or null. A code
// from a step at or before `usedStep` (the last one accepted) never counts again.
export function codeStep(secret: string, code: string, usedStep = 0, now = Date.now()) {
  const typed = String(code).replace(/\s/g, '')
  if (!/^\d{6}$/.test(typed)) return null
  const step = currentStep(now)
  for (const candidate of [step, step - 1, step + 1]) {
    if (candidate <= usedStep) continue
    if (timingSafeEqual(Buffer.from(totp(secret, candidate)), Buffer.from(typed))) return candidate
  }
  return null
}

// What an authenticator app scans.
export function otpauthURL(secret: string, account: string, issuer: string) {
  const label = encodeURIComponent(`${issuer}:${account}`)
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: String(stepSeconds),
  })
  return `otpauth://totp/${label}?${query}`
}
