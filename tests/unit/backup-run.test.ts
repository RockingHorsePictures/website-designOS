import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { backupKeyPair } from '@/lib/backup/crypto'
import { backupConfig, copyMedia, expired, keepDaily, keepMonthly } from '@/lib/backup/run'
import { folderStore } from '@/lib/backup/store'

describe('nightly backups', () => {
  it('keeps the newest 30 dailies and 12 monthlies', () => {
    expect([keepDaily, keepMonthly]).toEqual([30, 12])
    const days = Array.from(
      { length: 33 },
      (_, i) => `db/daily/2026-11-${String(i + 1).padStart(2, '0')}.dosbk`,
    )
    expect(expired(days, 30)).toEqual(days.slice(0, 3).reverse())
    expect(expired(days.slice(0, 5), 30)).toEqual([])
  })

  it('is off, and says why, until both the store and the public key are set', () => {
    const { publicKey } = backupKeyPair()
    expect(backupConfig({})).toEqual({
      problem: expect.stringContaining('DESIGNOS_BACKUP_BLOB_TOKEN'),
    })
    expect(backupConfig({ DESIGNOS_BACKUP_BLOB_TOKEN: 'vercel_blob_rw_x_y' })).toEqual({
      problem: expect.stringContaining('DESIGNOS_BACKUP_PUBLIC_KEY'),
    })
    expect(
      backupConfig({ DESIGNOS_BACKUP_BLOB_TOKEN: 't', DESIGNOS_BACKUP_PUBLIC_KEY: 'short' }),
    ).toEqual({ problem: expect.stringContaining('npm run backup:keys') })
    const on = backupConfig({
      DESIGNOS_BACKUP_BLOB_TOKEN: 't',
      DESIGNOS_BACKUP_PUBLIC_KEY: publicKey,
    })
    expect('store' in on && on.store.kind).toBe('blob')
    // The site's own Blob token never counts as the backup store.
    expect(
      backupConfig({ BLOB_READ_WRITE_TOKEN: 't', DESIGNOS_BACKUP_PUBLIC_KEY: publicKey }),
    ).toHaveProperty('problem')
  })

  it('copies media that is new or changed, and refuses paths outside the store', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-media-'))
    try {
      const store = folderStore(dir)
      const files = new Map([
        ['a/one.jpg', 'one'],
        ['b/two.jpg', 'two'],
      ])
      const media = {
        list: async () => [...files].map(([pathname, body]) => ({ pathname, size: body.length })),
        read: async (pathname: string) => Readable.from([Buffer.from(files.get(pathname)!)]),
      }
      expect(await copyMedia(store, media)).toEqual({ copied: 2, left: 0 })
      expect(await copyMedia(store, media)).toEqual({ copied: 0, left: 0 })
      files.set('a/one.jpg', 'one, edited')
      expect(await copyMedia(store, media)).toEqual({ copied: 1, left: 0 })
      await expect(store.put('../outside.txt', Readable.from(['x']))).rejects.toThrow(
        /Invalid backup path/,
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
