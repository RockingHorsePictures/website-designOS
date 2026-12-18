// Ed25519 signing for the fleet, matching src/lib/fleet-status.ts in each site. Kept standalone so
// this folder can be copied into its own repository.
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'

const pkcs8Prefix = Buffer.from('302e020100300506032b657004220420', 'hex')
const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')

/** @param {string} text base64 of the 32-byte private seed */
export function privateKeyFrom(text) {
  const seed = Buffer.from(String(text || '').trim(), 'base64')
  if (seed.length !== 32)
    throw new Error('FLEET_PRIVATE_KEY must be the 32-byte key from keys.mjs.')
  return createPrivateKey({ key: Buffer.concat([pkcs8Prefix, seed]), format: 'der', type: 'pkcs8' })
}

/** @param {string} text base64 of the 32-byte public key */
export function publicKeyFrom(text) {
  try {
    const raw = Buffer.from(String(text || '').trim(), 'base64')
    if (raw.length !== 32) return null
    return createPublicKey({ key: Buffer.concat([spkiPrefix, raw]), format: 'der', type: 'spki' })
  } catch {
    return null
  }
}

/** @param {import('node:crypto').KeyObject} key */
export function publicKeyText(key) {
  const der = createPublicKey(key).export({ format: 'der', type: 'spki' })
  return der.subarray(spkiPrefix.length).toString('base64')
}

export function newKeyPair() {
  const { privateKey } = generateKeyPairSync('ed25519')
  const der = privateKey.export({ format: 'der', type: 'pkcs8' })
  return {
    privateKey: der.subarray(pkcs8Prefix.length).toString('base64'),
    publicKey: publicKeyText(privateKey),
  }
}

/** @param {import('node:crypto').KeyObject} privateKey @param {string} origin @param {number} time */
export function requestHeader(privateKey, origin, time) {
  const message = `designos-status\n${new URL(origin).origin}\n${time}`
  return `DesignOS-Fleet t=${time}, sig=${sign(null, Buffer.from(message), privateKey).toString('base64')}`
}

/** @param {string} body @param {string} signature @param {import('node:crypto').KeyObject} key */
export function verifyBody(body, signature, key) {
  try {
    return verify(null, Buffer.from(body), key, Buffer.from(signature, 'base64'))
  } catch {
    return false
  }
}
