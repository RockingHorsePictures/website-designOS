import type { Payload } from 'payload'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { cms } from '@/lib/cms'
import { designosVersion } from '@/lib/release-format'
import { latestRun } from '@/lib/health-runs'
import { backupConfig, latestBackup } from '@/lib/backup/run'
import { channelRelease } from '@/lib/release-cache'
import { migrations } from '@/migrations'
import {
  publicKeyFrom,
  publicKeyText,
  signBody,
  siteKey,
  verifiedRequest,
  type FleetStatus,
} from '@/lib/fleet-status'

// The site's status for uptime checks and the fleet (docs/OPERATIONS.md#fleet). Anyone gets only
// whether the site and its database answer. A request the fleet signed gets the full status,
// signed by the site.
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle

export async function GET(request: Request) {
  const started = Date.now()
  let payload: Payload | null = null
  let database: FleetStatus['database'] = { ok: false, ms: null }
  try {
    payload = await cms()
    await db(payload).execute(sql`SELECT 1`)
    database = { ok: true, ms: Date.now() - started }
  } catch {
    // Reported below as not ok.
  }
  const origin = new URL(request.url).origin
  const time = verifiedRequest(
    request.headers.get('authorization'),
    origin,
    publicKeyFrom(process.env.DESIGNOS_FLEET_PUBLIC_KEY || ''),
  )
  if (time === null || !process.env.PAYLOAD_SECRET)
    return Response.json({ ok: database.ok }, { status: database.ok ? 200 : 503, headers })

  const key = siteKey(process.env.PAYLOAD_SECRET)
  const safely = async <T>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return payload ? await read() : null
    } catch {
      return null
    }
  }
  const applied = await safely(async () => {
    const { rows } = await db(payload!).execute(sql`SELECT name FROM payload_migrations`)
    return new Set(rows.map((row) => String((row as { name: unknown }).name)))
  })
  const run = await safely(() => latestRun(payload!))
  const live = await safely(async () => Boolean((await channelRelease(payload!, 'live'))?.snapshot))
  const lastBackup = await safely(() => latestBackup(payload!))
  const backups = backupConfig()
  const status: FleetStatus = {
    format: 'design-os-status-v1',
    site: origin,
    request: time,
    checkedAt: new Date().toISOString(),
    version: designosVersion,
    environment: process.env.SITE_ENV || 'local',
    commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
    deployment: process.env.VERCEL_DEPLOYMENT_ID || null,
    database,
    migrations: applied
      ? {
          applied: applied.size,
          pending: migrations.map((m) => m.name).filter((name) => !applied.has(name)),
        }
      : null,
    live: Boolean(live),
    health: run ? { at: run.at, score: run.score, counts: run.counts } : null,
    backup: {
      at: lastBackup?.lastGood ?? null,
      problem:
        'problem' in backups
          ? backups.problem
          : lastBackup && !lastBackup.ok
            ? `The latest backup failed: ${lastBackup.error}`
            : null,
    },
    publicKey: publicKeyText(key),
  }
  const body = JSON.stringify(status)
  return new Response(body, {
    status: database.ok ? 200 : 503,
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'X-DesignOS-Signature': signBody(body, key),
    },
  })
}
