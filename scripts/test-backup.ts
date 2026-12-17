// Backups on disposable databases: a run writes an encrypted dump and copies new media to the
// backup store, keeps 30 dailies and 12 monthlies, records the run (and a failed one); the restore
// drill restores it into a second, freshly migrated database with every row, refuses a database
// with content, and a changed file is refused.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { after, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local databases only.')
const { default: pg } = await import('pg')
// The drill restores into a second database, made and migrated here: <this database>_restore.
const source = new URL(process.env.DATABASE_URL!)
const targetName = `${source.pathname.slice(1)}_restore`
if (!/^designos_(ci_\w+|test)_restore$/.test(targetName))
  throw new Error('Disposable test databases only (designos_test or designos_ci_*).')
const target = Object.assign(new URL(source), { pathname: `/${targetName}` }).toString()
{
  const server = new pg.Client({
    connectionString: Object.assign(new URL(source), { pathname: '/postgres' }).toString(),
  })
  await server.connect()
  await server.query(`DROP DATABASE IF EXISTS "${targetName}" WITH (FORCE)`)
  await server.query(`CREATE DATABASE "${targetName}"`)
  await server.end()
  const migrated = spawnSync('npm run migrate', {
    env: { ...process.env, DATABASE_URL: target },
    encoding: 'utf8',
    shell: true,
  })
  if (migrated.status !== 0)
    throw new Error(`Migrating ${targetName} failed:\n${migrated.stdout}${migrated.stderr}`)
}
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const { backupKeyPair } = await import('../src/lib/backup/crypto')
const { folderStore } = await import('../src/lib/backup/store')
const backup = await import('../src/lib/backup/run')
const payload = await getPayload({ config })
const db = (
  payload.db as unknown as {
    drizzle: { execute: (q: unknown) => Promise<{ rows: Record<string, unknown>[] }> }
  }
).drizzle
const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-backup-'))
const store = folderStore(path.join(dir, 'store'))
const keys = backupKeyPair()
const keyFile = path.join(dir, 'private-key.txt')
writeFileSync(keyFile, keys.privateKey)
const media = {
  files: new Map([
    ['a1/photo.jpg', Buffer.from('jpeg bytes')],
    ['b2/logo.svg', Buffer.from('<svg/>')],
  ]),
  async list() {
    return [...this.files].map(([pathname, body]) => ({ pathname, size: body.length }))
  },
  async read(pathname: string) {
    return Readable.from([this.files.get(pathname)!])
  },
}
// Each table's row count and a hash of its exact contents.
const counts = async (client: {
  query: (q: string) => Promise<{ rows: Record<string, unknown>[] }>
}) => {
  const result: Record<string, string> = {}
  const { rows } = await client.query(
    `SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema() AND tablename NOT IN ('payload_migrations', 'designos_backup_runs')`,
  )
  for (const { name } of rows as { name: string }[]) {
    const { rows: summary } = await client.query(
      `SELECT count(*) AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS hash FROM "${name}" t`,
    )
    result[name] = `${summary[0].n}:${summary[0].hash}`
  }
  return result
}
const restore = (...args: string[]) =>
  spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/backup-restore.ts', '--key-file', keyFile, ...args],
    {
      env: {
        ...process.env,
        DATABASE_URL: target,
        DESIGNOS_BACKUP_DIR: path.join(dir, 'store'),
        DESIGNOS_BACKUP_BLOB_TOKEN: '',
      },
      encoding: 'utf8',
    },
  )

after(async () => {
  await db.execute(sql`DELETE FROM designos_backup_runs`).catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
  await payload.destroy()
})
// Cases run in order and build on each other.
let sealed: Buffer

test('a run stores an encrypted dump and new media, and keeps 30 dailies and 12 monthlies', async () => {
  await db.execute(sql`DELETE FROM designos_backup_runs`)
  // A table the code also creates on first use (src/lib/content-transfer/server.ts), with rows.
  await db.execute(sql`INSERT INTO designos_import_map (source, collection, source_id, target_id)
    VALUES ('backup-test', 'pages', '1', '1') ON CONFLICT DO NOTHING`)
  // Old backups to be pruned: 35 earlier dailies and 13 earlier monthlies.
  for (let i = 1; i <= 35; i++) {
    const day = new Date(Date.UTC(2026, 11, 18) - i * 86_400_000).toISOString().slice(0, 10)
    await store.put(`db/daily/${day}.dosbk`, Readable.from(['old']))
  }
  for (let i = 1; i <= 13; i++) {
    const month = new Date(Date.UTC(2026, 11 - i, 1)).toISOString().slice(0, 7)
    await store.put(`db/monthly/${month}.dosbk`, Readable.from(['old']))
  }
  const now = new Date('2026-12-18T03:30:00Z')
  const run = await backup.runBackup(payload, {
    now,
    config: { store, publicKey: keys.publicKey },
    media,
    trigger: 'manual',
  })
  assert.equal(run.file, 'db/daily/2026-12-18.dosbk')
  assert.ok(run.bytes > 500 && run.tables > 30 && run.rows > 20, JSON.stringify(run))
  assert.equal(run.mediaCopied, 2)
  const stored = (await store.list('')).map((f) => f.pathname)
  assert.equal(stored.filter((p) => p.startsWith('db/daily/')).length, 30)
  assert.equal(stored.filter((p) => p.startsWith('db/monthly/')).length, 12)
  assert.ok(stored.includes('db/monthly/2026-12.dosbk'))
  assert.ok(!stored.includes('db/daily/2026-11-12.dosbk'), 'the oldest dailies are removed')
  assert.equal(run.removed, 6 + 2)
  assert.ok(stored.includes('media/a1/photo.jpg') && stored.includes('media/b2/logo.svg'))
  sealed = readFileSync(path.join(dir, 'store', 'db', 'daily', '2026-12-18.dosbk'))
  assert.equal(sealed.subarray(0, 5).toString(), 'DOSBK')
  assert.ok(!sealed.includes(Buffer.from('payload_migrations')), 'the dump is encrypted')
})

test('runs are recorded, a failed one with its reason and the last good backup', async () => {
  media.files.set('c3/new.png', Buffer.from('png'))
  const again = await backup.runBackup(payload, {
    now: new Date('2026-12-19T03:30:00Z'),
    config: { store, publicKey: keys.publicKey },
    media,
  })
  assert.equal(again.mediaCopied, 1, 'only new media is copied')
  assert.ok(!(await store.list('db/monthly/')).some((f) => f.pathname > 'db/monthly/2026-12.dosbk'))
  let latest = await backup.latestBackup(payload)
  assert.equal(latest?.ok, true)
  assert.equal(latest?.at, '2026-12-19T03:30:00.000Z')
  await assert.rejects(
    backup.runBackup(payload, {
      now: new Date('2026-12-20T03:30:00Z'),
      config: { problem: 'Backups are off: test.' },
      media: null,
    }),
    /Backups are off/,
  )
  latest = await backup.latestBackup(payload)
  assert.deepEqual(
    [latest?.ok, latest?.error, latest?.lastGood],
    [false, 'Backups are off: test.', '2026-12-19T03:30:00.000Z'],
  )
})

test('the drill opens a backup, and refuses a changed one or the wrong key', () => {
  const check = restore('--from', 'db/daily/2026-12-18.dosbk', '--check')
  assert.equal(check.status, 0, check.stderr + check.stdout)
  assert.match(check.stdout, /opens/)
  const changed = Buffer.from(sealed)
  changed[sealed.length - 40] ^= 1
  writeFileSync(path.join(dir, 'changed.dosbk'), changed)
  const refused = restore('--file', path.join(dir, 'changed.dosbk'), '--check')
  assert.notEqual(refused.status, 0)
  assert.match(refused.stderr, /changed, cut off/)
  const wrongKey = path.join(dir, 'other-key.txt')
  writeFileSync(wrongKey, backupKeyPair().privateKey)
  const other = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      'scripts/backup-restore.ts',
      '--key-file',
      wrongKey,
      '--file',
      path.join(dir, 'store', 'db', 'daily', '2026-12-18.dosbk'),
      '--check',
    ],
    { encoding: 'utf8', env: process.env },
  )
  assert.match(other.stderr, /different key/)
})

test('the drill restores every row, exactly, into a new database, and refuses to drop any', async () => {
  const original = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await original.connect()
  const beforeCounts = await counts(original)
  const pages = (await original.query(`SELECT * FROM pages ORDER BY id`)).rows
  await original.end()
  const restored = restore('--from', 'db/daily/2026-12-18.dosbk')
  assert.equal(restored.status, 0, restored.stderr + restored.stdout)
  assert.match(restored.stdout, /Restored db\/daily\/2026-12-18\.dosbk/)
  const copy = new pg.Client({ connectionString: target })
  await copy.connect()
  const afterCounts = await counts(copy)
  assert.deepEqual(afterCounts, beforeCounts)
  assert.deepEqual((await copy.query(`SELECT * FROM pages ORDER BY id`)).rows, pages)
  // New rows get new ids after the restored ones.
  const next = await copy.query(`SELECT nextval(pg_get_serial_sequence('pages', 'id')) AS id`)
  assert.ok(Number(next.rows[0].id) > Math.max(0, ...pages.map((p) => Number(p.id))))
  assert.ok(Number(afterCounts.designos_import_map.split(':')[0]) > 0)

  // A backup table with rows that this database lacks refuses the restore and changes nothing.
  const { dumpFormat, restoreDump } = await import('../src/lib/backup/dump')
  type Line = import('../src/lib/backup/dump').Line
  async function* foreign(): AsyncGenerator<Line> {
    yield [dumpFormat, { version: 'test', taken: '', migrations: [] }]
    yield ['table', 'designos_not_here', ['id']]
    yield ['row', { id: 1 }]
    yield ['end', { tables: { designos_not_here: 1 } }]
  }
  await assert.rejects(restoreDump(copy, foreign()), /no table designos_not_here \(1 rows\)/)
  assert.deepEqual(await counts(copy), beforeCounts)
  await copy.end()
})

test('it refuses a database with content', () => {
  const twice = restore('--from', 'db/daily/2026-12-18.dosbk')
  assert.notEqual(twice.status, 0)
  assert.match(twice.stderr, /already has content/)
  const live = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      'scripts/backup-restore.ts',
      '--key-file',
      keyFile,
      '--from',
      'db/daily/2026-12-18.dosbk',
    ],
    {
      env: {
        ...process.env,
        DESIGNOS_BACKUP_DIR: path.join(dir, 'store'),
        DESIGNOS_BACKUP_BLOB_TOKEN: '',
      },
      encoding: 'utf8',
    },
  )
  assert.notEqual(live.status, 0)
  assert.match(live.stderr, /live site’s record|already has content/)
})

test('the nightly job runs through the job queue and makes a backup', async () => {
  // The nightly job itself, through Payload's job queue, with the site's settings.
  process.env.DESIGNOS_BACKUP_DIR = path.join(dir, 'store')
  process.env.DESIGNOS_BACKUP_PUBLIC_KEY = keys.publicKey
  delete process.env.DESIGNOS_BACKUP_BLOB_TOKEN
  // The earlier runs were dated ahead of today; start afresh so today's is the latest.
  await store.remove((await store.list('db/')).map((f) => f.pathname))
  await db.execute(sql`DELETE FROM designos_backup_runs`)
  const job = await payload.jobs.queue({ task: 'backupSite', input: {}, queue: backup.backupQueue })
  await payload.jobs.run({ queue: backup.backupQueue })
  // A job that succeeds is removed; one that failed stays, with its error.
  const left = await payload.find({ collection: 'payload-jobs', where: { id: { equals: job.id } } })
  assert.equal(left.docs.length, 0, JSON.stringify(left.docs[0]?.log ?? left.docs[0]?.error))
  const today = `db/daily/${new Date().toISOString().slice(0, 10)}.dosbk`
  assert.ok((await store.list('db/daily/')).some((f) => f.pathname === today))
  assert.equal((await backup.latestBackup(payload))?.ok, true)
})
