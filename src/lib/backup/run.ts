import { sql } from '@payloadcms/db-postgres'
import type { Payload, TaskConfig } from 'payload'
import type { Pool } from 'pg'
import { PassThrough, Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { designosVersion } from '../release-format'
import { siteOrigin } from '../urls'
import { backupPublicKey, encryptStream } from './crypto'
import { dumpDatabase } from './dump'
import { backupStore, type BackupStore } from './store'

// Nightly backups (owner decision 2026-12-17; docs/OPERATIONS.md#backups):
// - the whole database, compressed and encrypted to the owner's public key
//   (DESIGNOS_BACKUP_PUBLIC_KEY), as db/daily/<date>.dosbk; the first of each month is also kept as
//   db/monthly/<month>.dosbk;
// - media files from the site's own Blob store not yet copied, as media/<their path>;
// - the newest 30 dailies and 12 monthlies are kept, older ones removed. Media copies stay.
// It goes to a separate private store (DESIGNOS_BACKUP_BLOB_TOKEN), so losing or misusing the
// site's own store or database cannot take the backups with it.

export const backupTask = 'backupSite'
export const backupQueue = 'backups'
// Every day at 03:30 UTC, before the 05:00 health check.
export const backupSchedule = '0 30 3 * * *'
export const keepDaily = 30
export const keepMonthly = 12
const mediaBudgetMs = 120_000
const mediaPerRun = 500

export type BackupConfig = { store: BackupStore; publicKey: string } | { problem: string }

export function backupConfig(env: Record<string, string | undefined> = process.env): BackupConfig {
  const store = backupStore(env)
  if (!store)
    return {
      problem: 'Backups are off: DESIGNOS_BACKUP_BLOB_TOKEN is not set (docs/OPERATIONS.md).',
    }
  if (!env.DESIGNOS_BACKUP_PUBLIC_KEY)
    return {
      problem: 'Backups are off: DESIGNOS_BACKUP_PUBLIC_KEY is not set (npm run backup:keys).',
    }
  try {
    backupPublicKey(env.DESIGNOS_BACKUP_PUBLIC_KEY)
  } catch (error) {
    return { problem: (error as Error).message }
  }
  return { store, publicKey: env.DESIGNOS_BACKUP_PUBLIC_KEY }
}

type Db = { drizzle: { execute: (q: unknown) => Promise<{ rows: Record<string, unknown>[] }> } }
const db = (payload: Payload) => (payload.db as unknown as Db).drizzle
const poolOf = (payload: Payload) => (payload.db as unknown as { pool: Pool }).pool

// Which old backups to remove: everything past the newest `keep`, by name (names sort by date).
export function expired(pathnames: string[], keep: number) {
  return [...pathnames].sort().reverse().slice(keep)
}

export type BackupResult = {
  id: number
  file: string
  bytes: number
  tables: number
  rows: number
  mediaCopied: number
  mediaLeft: number
  removed: number
}

export async function runBackup(
  payload: Payload,
  options: {
    trigger?: 'scheduled' | 'manual'
    now?: Date
    config?: BackupConfig
    media?: MediaSource | null
  } = {},
): Promise<BackupResult> {
  const now = options.now ?? new Date()
  const config = options.config ?? backupConfig()
  const started = await db(payload).execute(
    sql`INSERT INTO designos_backup_runs (started_at, trigger) VALUES (${now.toISOString()}, ${options.trigger ?? 'scheduled'}) RETURNING id`,
  )
  const id = Number(started.rows[0].id)
  try {
    if ('problem' in config) throw new Error(config.problem)
    const { store } = config
    const day = now.toISOString().slice(0, 10)
    const file = `db/daily/${day}.dosbk`

    let tables = 0
    let rows = 0
    const lines = dumpDatabase(poolOf(payload), {
      createdAt: now.toISOString(),
      version: designosVersion,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
      site: siteOrigin(),
    })
    const counted = (async function* () {
      for await (const text of lines) {
        if (text.startsWith('["end",')) {
          const counts = JSON.parse(text)[1].tables as Record<string, number>
          tables = Object.keys(counts).length
          rows = Object.values(counts).reduce((a, b) => a + b, 0)
        }
        yield text
      }
    })()
    // A failure anywhere (the database, compression, the store) fails the whole run.
    const body = new PassThrough()
    const written = pipeline(
      Readable.from(counted),
      createGzip(),
      encryptStream(backupPublicKey(config.publicKey)),
      body,
    )
    const stored = store.put(file, body).catch((error) => {
      body.destroy(error)
      throw error
    })
    const [{ size }] = await Promise.all([stored, written])

    const month = `db/monthly/${day.slice(0, 7)}.dosbk`
    const monthlies = await store.list('db/monthly/')
    if (!monthlies.some((f) => f.pathname === month)) await store.copy(file, month)

    const old = [
      ...expired(
        (await store.list('db/daily/')).map((f) => f.pathname),
        keepDaily,
      ),
      ...expired(
        (await store.list('db/monthly/')).map((f) => f.pathname),
        keepMonthly,
      ),
    ]
    if (old.length) await store.remove(old)

    const media = options.media === undefined ? siteMedia() : options.media
    const copied = media ? await copyMedia(store, media) : { copied: 0, left: 0 }

    await db(payload).execute(sql`
      UPDATE designos_backup_runs SET finished_at = ${new Date().toISOString()}, ok = true,
        file = ${file}, bytes = ${size}, tables = ${tables}, rows = ${rows},
        media_copied = ${copied.copied}, media_left = ${copied.left}, removed = ${old.length}
      WHERE id = ${id}`)
    return {
      id,
      file,
      bytes: size,
      tables,
      rows,
      mediaCopied: copied.copied,
      mediaLeft: copied.left,
      removed: old.length,
    }
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000)
    await db(payload).execute(sql`
      UPDATE designos_backup_runs SET finished_at = ${new Date().toISOString()}, ok = false, error = ${message}
      WHERE id = ${id}`)
    throw error
  }
}

// The site's media: files in its own Blob store (local development keeps them in folders, which
// are not copied).
export type MediaSource = {
  list(): Promise<{ pathname: string; size: number }[]>
  read(pathname: string): Promise<Readable>
}

export function siteMedia(
  env: Record<string, string | undefined> = process.env,
): MediaSource | null {
  const token = env.BLOB_READ_WRITE_TOKEN
  const storeId = token ? undefined : env.BLOB_STORE_ID
  if (!token && !storeId) return null
  const auth = token ? { token } : { storeId }
  return {
    async list() {
      const { list } = await import('@vercel/blob')
      const files: { pathname: string; size: number }[] = []
      let cursor: string | undefined
      do {
        const page = await list({ ...auth, cursor, limit: 1000 })
        for (const b of page.blobs) files.push({ pathname: b.pathname, size: b.size })
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      return files
    },
    async read(pathname) {
      const { get } = await import('@vercel/blob')
      const result = await get(pathname, { ...auth, access: 'public', useCache: false })
      if (!result || result.statusCode !== 200)
        throw new Error(`Media file ${pathname} is missing.`)
      return Readable.fromWeb(result.stream as import('node:stream/web').ReadableStream)
    },
  }
}

export async function copyMedia(store: BackupStore, media: MediaSource) {
  const have = new Map((await store.list('media/')).map((f) => [f.pathname, f.size]))
  const todo = (await media.list()).filter((f) => have.get(`media/${f.pathname}`) !== f.size)
  const until = Date.now() + mediaBudgetMs
  let copied = 0
  for (const file of todo) {
    if (copied >= mediaPerRun || Date.now() > until) break
    await store.put(`media/${file.pathname}`, await media.read(file.pathname))
    copied++
  }
  return { copied, left: todo.length - copied }
}

export type LatestBackup = {
  at: string
  ok: boolean
  file: string | null
  bytes: number | null
  error: string | null
  lastGood: string | null
}

export async function latestBackup(payload: Payload): Promise<LatestBackup | null> {
  const { rows } = await db(payload).execute(sql`
    SELECT started_at, ok, file, bytes, error,
      (SELECT max(started_at) FROM designos_backup_runs WHERE ok) AS last_good
    FROM designos_backup_runs WHERE finished_at IS NOT NULL ORDER BY started_at DESC LIMIT 1`)
  const row = rows[0]
  if (!row) return null
  const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null)
  return {
    at: iso(row.started_at)!,
    ok: Boolean(row.ok),
    file: (row.file as string) ?? null,
    bytes: row.bytes == null ? null : Number(row.bytes),
    error: (row.error as string) ?? null,
    lastGood: iso(row.last_good),
  }
}

// Runs are kept for a year.
export async function pruneBackupRuns(payload: Payload, now = new Date()) {
  const cutoff = new Date(now.getTime() - 366 * 86_400_000).toISOString()
  await db(payload).execute(sql`DELETE FROM designos_backup_runs WHERE started_at < ${cutoff}`)
}

export const backupSiteTask: TaskConfig<{ input: object; output: { run: number } }> = {
  slug: backupTask,
  label: 'Back up the site',
  retries: 0,
  schedule: [{ cron: backupSchedule, queue: backupQueue }],
  inputSchema: [],
  outputSchema: [{ name: 'run', type: 'number', required: true }],
  handler: async ({ req }) => {
    // Without a backup store (local development, or not set up yet) there is nothing to do.
    const config = backupConfig()
    if ('problem' in config && !process.env.VERCEL) return { output: { run: 0 } }
    await pruneBackupRuns(req.payload)
    const run = await runBackup(req.payload, { trigger: 'scheduled', config })
    return { output: { run: run.id } }
  },
}
