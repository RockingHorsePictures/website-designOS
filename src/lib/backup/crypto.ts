import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto'
import { Transform } from 'node:stream'

// Backups are encrypted to the owner's public key (owner decision 2026-12-17): the site holds only
// DESIGNOS_BACKUP_PUBLIC_KEY, so nothing on the site or in the backup store can read a backup;
// the private key stays offline with the owner and is needed only to restore.
//
// Each file: "DOSBK" + format byte 1 + a one-off X25519 public key (32 bytes) + a 7-byte nonce
// prefix, then the data in AES-256-GCM segments of 64 KiB, each with its own 16-byte tag (the
// STREAM construction, as in age): the nonce is the prefix, the segment's number and a flag on the
// last one. The key is HKDF-SHA256 of the X25519 shared secret, bound to both public keys. Nothing
// is released until its segment is verified, and a changed, reordered or cut-off file fails.

const magic = Buffer.from('DOSBK\x01', 'latin1')
const prefixLength = 7
const headerLength = magic.length + 32 + prefixLength
const tagLength = 16
const segment = 64 * 1024
const pkcs8Prefix = Buffer.from('302e020100300506032b656e04220420', 'hex')
const spkiPrefix = Buffer.from('302a300506032b656e032100', 'hex')

export function backupKeyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('x25519')
  return {
    privateKey: privateKey
      .export({ format: 'der', type: 'pkcs8' })
      .subarray(pkcs8Prefix.length)
      .toString('base64'),
    publicKey: rawPublic(publicKey).toString('base64'),
  }
}

const rawPublic = (key: KeyObject) =>
  (key.type === 'public' ? key : createPublicKey(key))
    .export({ format: 'der', type: 'spki' })
    .subarray(spkiPrefix.length)

export function backupPublicKey(text: string): KeyObject {
  const raw = Buffer.from(String(text || '').trim(), 'base64')
  if (raw.length !== 32)
    throw new Error('DESIGNOS_BACKUP_PUBLIC_KEY must be the public key from npm run backup:keys.')
  return createPublicKey({ key: Buffer.concat([spkiPrefix, raw]), format: 'der', type: 'spki' })
}

export function backupPrivateKey(text: string): KeyObject {
  const raw = Buffer.from(String(text || '').trim(), 'base64')
  if (raw.length !== 32)
    throw new Error('That is not a backup private key from npm run backup:keys.')
  return createPrivateKey({ key: Buffer.concat([pkcs8Prefix, raw]), format: 'der', type: 'pkcs8' })
}

const fileKey = (shared: Buffer, oneOff: Buffer, recipient: Buffer) =>
  Buffer.from(
    hkdfSync('sha256', shared, Buffer.concat([oneOff, recipient]), 'design-os-backup-v1', 32),
  )

const nonceFor = (prefix: Buffer, counter: number, last: boolean) => {
  const nonce = Buffer.alloc(12)
  prefix.copy(nonce, 0)
  nonce.writeUInt32BE(counter, prefixLength)
  nonce[11] = last ? 1 : 0
  return nonce
}

const seal = (key: Buffer, prefix: Buffer, counter: number, last: boolean, data: Buffer) => {
  const cipher = createCipheriv('aes-256-gcm', key, nonceFor(prefix, counter, last))
  return Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()])
}

const tampered = 'The backup file was changed, cut off, or encrypted to a different key.'

const open = (key: Buffer, prefix: Buffer, counter: number, last: boolean, data: Buffer) => {
  const decipher = createDecipheriv('aes-256-gcm', key, nonceFor(prefix, counter, last))
  decipher.setAuthTag(data.subarray(data.length - tagLength))
  try {
    return Buffer.concat([
      decipher.update(data.subarray(0, data.length - tagLength)),
      decipher.final(),
    ])
  } catch {
    throw new Error(tampered)
  }
}

// A stream that encrypts what passes through it to the owner's public key.
export function encryptStream(recipient: KeyObject): Transform {
  const { privateKey, publicKey } = generateKeyPairSync('x25519')
  const oneOff = rawPublic(publicKey)
  const shared = diffieHellman({ privateKey, publicKey: recipient })
  const key = fileKey(shared, oneOff, rawPublic(recipient))
  const prefix = randomBytes(prefixLength)
  let pending = Buffer.alloc(0)
  let counter = 0
  let started = false
  const start = (stream: Transform) => {
    if (!started) stream.push(Buffer.concat([magic, oneOff, prefix]))
    started = true
  }
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      start(this)
      pending = Buffer.concat([pending, chunk])
      // A full segment is sealed only once more data follows it: the last one is marked.
      while (pending.length > segment) {
        this.push(seal(key, prefix, counter++, false, pending.subarray(0, segment)))
        pending = pending.subarray(segment)
      }
      done()
    },
    flush(done) {
      start(this)
      done(null, seal(key, prefix, counter, true, pending))
    },
  })
}

// The reverse, with the owner's private key. Each segment is verified before it is released.
export function decryptStream(privateKey: KeyObject): Transform {
  let pending = Buffer.alloc(0)
  let key: Buffer | null = null
  let prefix = Buffer.alloc(0)
  let counter = 0
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      try {
        pending = Buffer.concat([pending, chunk])
        if (!key) {
          if (pending.length < headerLength) return done()
          if (!pending.subarray(0, magic.length).equals(magic))
            throw new Error('This is not a Design OS backup file.')
          const oneOff = pending.subarray(magic.length, magic.length + 32)
          prefix = Buffer.from(pending.subarray(magic.length + 32, headerLength))
          const shared = diffieHellman({
            privateKey,
            publicKey: createPublicKey({
              key: Buffer.concat([spkiPrefix, oneOff]),
              format: 'der',
              type: 'spki',
            }),
          })
          key = fileKey(shared, Buffer.from(oneOff), rawPublic(privateKey))
          pending = pending.subarray(headerLength)
        }
        // Keep at least one segment back: it may be the last.
        while (pending.length > segment + tagLength) {
          this.push(open(key, prefix, counter++, false, pending.subarray(0, segment + tagLength)))
          pending = pending.subarray(segment + tagLength)
        }
        done()
      } catch (error) {
        done(error as Error)
      }
    },
    flush(done) {
      try {
        if (!key || pending.length < tagLength) throw new Error('The backup file is incomplete.')
        done(null, open(key, prefix, counter, true, pending))
      } catch (error) {
        done(error as Error)
      }
    },
  })
}
