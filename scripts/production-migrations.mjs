// Before a production deployment migrates (owner decisions of 2026-12-16):
// 1. A destructive migration (src/lib/migration-safety.mjs) is held until someone confirms it by
//    naming it in DESIGNOS_CONFIRM_DESTRUCTIVE.
// 2. The database is backed up to a Neon branch named for the commit (the last 5 are kept). If the
//    backup can't be made, the deployment stops: the live site keeps running unchanged.
// Both only happen when there are migrations to apply to a database that already holds a site (a
// new site's first deployment has nothing to lose).
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { declaresDestructive } from '../src/lib/migration-safety.mjs'

export const backupPrefix = 'designos-before-'
const neonAPI = 'https://console.neon.tech/api/v2'

export function migrationFiles(root = process.cwd()) {
  const dir = path.join(root, 'src', 'migrations')
  return readdirSync(dir)
    .filter((file) => /^\d{8}_\d{6}_.+\.ts$/.test(file))
    .sort()
    .map((file) => ({
      name: file.replace(/\.ts$/, ''),
      source: readFileSync(path.join(dir, file), 'utf8'),
    }))
}

// Names of the migrations already applied (none on a new database).
async function appliedMigrations(client) {
  const { rows } = await client.query(`SELECT to_regclass('public.payload_migrations') AS t`)
  if (!rows[0].t) return new Set()
  return new Set(
    (await client.query('SELECT name FROM payload_migrations')).rows.map((r) => r.name),
  )
}
// Migrations not yet applied to this database (all of them on a new one).
export async function pendingMigrations(client, files) {
  const done = await appliedMigrations(client)
  return files.filter((file) => !done.has(file.name))
}

// Pending destructive migrations nobody has confirmed yet.
export function unconfirmedDestructive(pending, confirmation = '') {
  const confirmed = new Set(confirmation.split(/[\s,]+/).filter(Boolean))
  return pending
    .filter((file) => declaresDestructive(file.source))
    .map((file) => file.name)
    .filter((name) => !confirmed.has(name))
}
export const holdMessage = (names) =>
  `\nThis deployment includes ${names.length === 1 ? 'a migration that removes or changes' : 'migrations that remove or change'} stored data: ${names.join(', ')}.\nIt has stopped before changing the database, so the live site keeps running unchanged.\nTo go ahead: check the reason in the migration file, then in Vercel → Settings → Environment Variables add DESIGNOS_CONFIRM_DESTRUCTIVE=${names.join(',')} to Production and redeploy. The database is backed up to a Neon branch first. Remove the variable afterwards.\n`

// The Neon compute endpoint a connection string uses (pooled hosts add "-pooler").
export function endpointID(databaseURL) {
  const host = new URL(databaseURL).hostname
  return host.split('.')[0].replace(/-pooler$/, '')
}
const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)

// Creates a branch of the database's own Neon branch (no compute, so it costs storage only), then
// removes this site's older backup branches beyond `keep`. Returns the new branch's name.
export async function neonBackup({
  apiKey,
  projectId,
  databaseURL,
  commit,
  keep = 5,
  now = new Date(),
  fetch = globalThis.fetch,
  log = console.log,
}) {
  const call = async (method, route, body) => {
    const res = await fetch(`${neonAPI}/projects/${encodeURIComponent(projectId)}${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'designos-deploy',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}))
      throw new Error(
        `Neon ${method} ${route.split('?')[0]} failed (${res.status}${detail?.message ? `: ${detail.message}` : ''})`,
      )
    }
    return res.json()
  }
  const id = endpointID(databaseURL)
  const { endpoints = [] } = await call('GET', '/endpoints')
  const endpoint = endpoints.find((e) => e.id === id)
  if (!endpoint)
    throw new Error(
      `the database's Neon endpoint (${id}) is not in project ${projectId}. Check NEON_PROJECT_ID.`,
    )
  const name = `${backupPrefix}${String(commit || 'manual').slice(0, 7)}-${stamp(now)}`
  const { branch } = await call('POST', '/branches', {
    branch: { parent_id: endpoint.branch_id, name },
  })
  // Pruning never stops a deployment: the backup itself was made.
  try {
    const { branches = [] } = await call('GET', '/branches')
    const old = branches
      .filter((b) => b.name?.startsWith(backupPrefix) && b.parent_id === endpoint.branch_id)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(keep)
    for (const b of old) await call('DELETE', `/branches/${encodeURIComponent(b.id)}`)
  } catch (error) {
    log(`Could not remove older backup branches (${error.message}). Remove them in Neon if needed.`)
  }
  return branch?.name || name
}

// Everything the production deployment checks before migrating. Returns a message to stop with,
// or null to go ahead.
export async function beforeProductionMigrate(
  client,
  { env = process.env, files = migrationFiles(), fetch = globalThis.fetch, log = console.log } = {},
) {
  const done = await appliedMigrations(client)
  const pending = files.filter((file) => !done.has(file.name))
  if (!pending.length) return null
  if (!done.size) {
    log('A new database: nothing to back up before the first migrations.')
    return null
  }
  const held = unconfirmedDestructive(pending, env.DESIGNOS_CONFIRM_DESTRUCTIVE)
  if (held.length) return holdMessage(held)
  const commit = env.VERCEL_GIT_COMMIT_SHA || ''
  const skip = env.DESIGNOS_SKIP_BACKUP || ''
  if (skip.length >= 7 && commit.startsWith(skip)) {
    log(`Skipping the pre-migration backup for commit ${skip}, as DESIGNOS_SKIP_BACKUP asks.`)
    return null
  }
  const once = `To deploy this commit without a backup, add DESIGNOS_SKIP_BACKUP=${commit.slice(0, 7) || '<commit>'} to Production and redeploy.`
  if (!env.NEON_API_KEY || !env.NEON_PROJECT_ID)
    return `\nThis deployment has ${pending.length} database migration(s) to apply, and backs the database up to a Neon branch first. Add NEON_API_KEY (Neon → Account settings → API keys) and NEON_PROJECT_ID (Neon → Project settings) to Production in Vercel → Settings → Environment Variables, then redeploy. The live site keeps running unchanged.\n${once}\n`
  try {
    const name = await neonBackup({
      apiKey: env.NEON_API_KEY,
      projectId: env.NEON_PROJECT_ID,
      databaseURL: env.DATABASE_URL_UNPOOLED || env.DATABASE_URL,
      commit,
      fetch,
      log,
    })
    log(`Backed up the database to the Neon branch ${name} before migrating.`)
    return null
  } catch (error) {
    return `\nThe database could not be backed up before migrating: ${error.message}\nThe deployment has stopped, so the live site keeps running unchanged. Fix the cause and redeploy.\n${once}\n`
  }
}
