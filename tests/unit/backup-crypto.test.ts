import { describe, expect, it } from 'vitest'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { randomBytes } from 'node:crypto'
import {
  backupKeyPair,
  backupPrivateKey,
  backupPublicKey,
  decryptStream,
  encryptStream,
} from '@/lib/backup/crypto'

const collect = async (source: Buffer, transform: NodeJS.ReadWriteStream, chunk = 1000) => {
  const parts: Buffer[] = []
  await pipeline(
    Readable.from(
      (function* () {
        for (let i = 0; i < source.length; i += chunk) yield source.subarray(i, i + chunk)
      })(),
    ),
    transform,
    async function* (input) {
      for await (const part of input) parts.push(part as Buffer)
    },
  )
  return Buffer.concat(parts)
}

describe('backup encryption', () => {
  const keys = backupKeyPair()
  const publicKey = backupPublicKey(keys.publicKey)
  const privateKey = backupPrivateKey(keys.privateKey)

  it('only the owner’s private key opens a backup, in any chunk size', async () => {
    const data = randomBytes(250_000)
    const sealed = await collect(data, encryptStream(publicKey))
    expect(sealed.subarray(0, 5).toString()).toBe('DOSBK')
    expect(sealed.includes(data.subarray(0, 64))).toBe(false)
    for (const size of [1, 7, 16, 61, 4096, 1_000_000])
      expect((await collect(sealed, decryptStream(privateKey), size)).equals(data)).toBe(true)
    // Two backups of the same data differ.
    expect((await collect(data, encryptStream(publicKey))).equals(sealed)).toBe(false)
  })

  it('an empty dump still round-trips', async () => {
    const sealed = await collect(Buffer.alloc(0), encryptStream(publicKey))
    expect((await collect(sealed, decryptStream(privateKey))).length).toBe(0)
  })

  it('refuses a changed, cut-off, foreign or wrong-key file', async () => {
    const sealed = await collect(
      Buffer.from('COPY pages FROM stdin;\n1\tHome\n'),
      encryptStream(publicKey),
    )
    const changed = Buffer.from(sealed)
    changed[60] ^= 1
    await expect(collect(changed, decryptStream(privateKey))).rejects.toThrow(/changed, cut off/)
    await expect(
      collect(sealed.subarray(0, sealed.length - 3), decryptStream(privateKey)),
    ).rejects.toThrow(/changed, cut off/)
    await expect(collect(sealed.subarray(0, 20), decryptStream(privateKey))).rejects.toThrow(
      /incomplete/,
    )
    await expect(collect(Buffer.alloc(80, 1), decryptStream(privateKey))).rejects.toThrow(
      /not a Design OS/,
    )
    const other = backupPrivateKey(backupKeyPair().privateKey)
    await expect(collect(sealed, decryptStream(other))).rejects.toThrow(/different key/)
  })

  it('verifies each 64 KiB segment before releasing it, and catches a cut between segments', async () => {
    const seg = 64 * 1024
    for (const size of [seg - 1, seg, seg + 1, 2 * seg, 3 * seg + 5]) {
      const data = randomBytes(size)
      const sealed = await collect(data, encryptStream(publicKey), 9000)
      expect((await collect(sealed, decryptStream(privateKey), 777)).equals(data)).toBe(true)
    }
    const data = randomBytes(3 * seg)
    const sealed = await collect(data, encryptStream(publicKey))
    const header = 6 + 32 + 7
    // Cut cleanly after the first or second segment: the rest of the file is missing.
    for (const segments of [1, 2])
      await expect(
        collect(sealed.subarray(0, header + segments * (seg + 16)), decryptStream(privateKey)),
      ).rejects.toThrow(/changed, cut off/)
    // With the wrong key nothing at all comes out.
    const out: Buffer[] = []
    const other = backupPrivateKey(backupKeyPair().privateKey)
    await expect(
      pipeline(Readable.from([sealed]), decryptStream(other), async function* (input) {
        for await (const part of input) out.push(part as Buffer)
      }),
    ).rejects.toThrow(/different key/)
    expect(out.length).toBe(0)
  })

  it('explains a malformed key', () => {
    expect(() => backupPublicKey('nope')).toThrow(/DESIGNOS_BACKUP_PUBLIC_KEY/)
    expect(() => backupPrivateKey('')).toThrow(/backup private key/)
  })
})
