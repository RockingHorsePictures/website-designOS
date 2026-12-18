#!/usr/bin/env node
// Makes the fleet's key pair. The public key goes on every site (DESIGNOS_FLEET_PUBLIC_KEY); the
// private key becomes this repository's FLEET_PRIVATE_KEY secret. The private key is written to a
// file readable only by you, never printed: paste it into the secret, then delete the file.
import { writeFileSync } from 'node:fs'
import { newKeyPair } from './sign.mjs'

const file = process.argv[2] || 'fleet-private-key.txt'
const { privateKey, publicKey } = newKeyPair()
try {
  // 'wx' never overwrites: an existing key file is left as it is.
  writeFileSync(file, privateKey + '\n', { mode: 0o600, flag: 'wx' })
} catch (error) {
  if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST') throw error
  console.error(`${file} already exists; move it away first so a key is never overwritten.`)
  process.exit(1)
}
console.log(`Public key (DESIGNOS_FLEET_PUBLIC_KEY on every site):\n${publicKey}\n`)
console.log(
  `Private key written to ${file}. Save it as this repository's FLEET_PRIVATE_KEY secret, then delete the file.`,
)
