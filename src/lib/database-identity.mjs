// Stops a code preview that is connected to the live database. Production builds record a
// fingerprint of their database server; database branches (Neon preview branching) copy that
// record but run on a different server, so a preview that still sees the live server's
// fingerprint would be reading and migrating live data. Checked when a preview is built
// (scripts/vercel-build.mjs) and again when it starts (payload.config.ts), and it fails closed:
// a preview whose database holds no record at all cannot prove it is a copy, so it stops too.
import { createHash } from 'node:crypto'
import pg from 'pg'

// Pooled and direct Neon hosts differ only by "-pooler"; both are the same database.
/** @param {string} connectionString */
export function databaseFingerprint(connectionString) {
  const host = new URL(connectionString).hostname.toLowerCase().replace('-pooler.', '.')
  return createHash('sha256').update(host).digest('hex').slice(0, 32)
}

/** @typedef {{ query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }> }} Client */

/** @param {Client} sqlClient */
const table = (sqlClient) =>
  sqlClient.query(`CREATE TABLE IF NOT EXISTS designos_database_identity (
    environment text PRIMARY KEY,
    fingerprint text NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now())`)

/** @param {string} connectionString @param {Client} client */
export async function recordProductionDatabase(connectionString, client) {
  await table(client)
  await client.query(
    `INSERT INTO designos_database_identity (environment, fingerprint) VALUES ('production', $1)
     ON CONFLICT (environment) DO UPDATE SET fingerprint = EXCLUDED.fingerprint, recorded_at = now()`,
    [databaseFingerprint(connectionString)],
  )
}

/** @param {Client} client */
async function productionFingerprint(client) {
  const { rows } = await client
    .query(`SELECT fingerprint FROM designos_database_identity WHERE environment = 'production'`)
    .catch((error) => {
      if (error.code === '42P01') return { rows: [] } // table not created yet: no production record
      throw error
    })
  return rows[0]?.fingerprint ?? null
}

// True when this database is the one production last recorded.
/** @param {string} connectionString @param {Client} client */
export async function isProductionDatabase(connectionString, client) {
  return (await productionFingerprint(client)) === databaseFingerprint(connectionString)
}

// The Design OS product repository runs its demo on a shared demo database that production never
// records (its Production builds are skipped). Sites made from it are never this repository.
/** @param {Record<string, string | undefined>} env */
export const isProductRepository = (env) =>
  env.VERCEL_GIT_REPO_OWNER === 'RockingHorsePictures' &&
  env.VERCEL_GIT_REPO_SLUG === 'website-designOS'

export const previewDatabaseMessages = {
  live: 'This code preview is connected to your live database, so it has stopped before changing anything. In Vercel → Storage → your Neon database → Projects → ⋮ → Update Project Connection, switch on "Require Active Resource Before Deploy", tick Preview under "Create Database Branch For Deployment", save, then redeploy this preview. (Or remove DESIGNOS_PREVIEW_DATA from the Preview environment.) Your live site is not affected.',
  unproven:
    'This code preview cannot prove it has its own copy of the database: the database it is connected to has no record of the live site. Redeploy Production once (Vercel → Deployments → the latest Production deployment → ⋮ → Redeploy), then redeploy this preview. If this site has never been published to Production, deploy Production first. Your live site is not affected.',
}

// Why a hosted code preview must not run on this database ('live' or 'unproven'), or null.
/** @param {string} connectionString @param {Client} client @param {Record<string, string | undefined>} [env] */
export async function previewDatabaseProblem(connectionString, client, env = process.env) {
  const recorded = await productionFingerprint(client)
  if (recorded === databaseFingerprint(connectionString)) return 'live'
  if (!recorded && !isProductRepository(env)) return 'unproven'
  return null
}

/** @template T @param {string} connectionString @param {(client: pg.Client) => Promise<T>} action */
export async function withDatabase(connectionString, action) {
  const client = new pg.Client({ connectionString })
  await client.connect()
  try {
    return await action(client)
  } finally {
    await client.end()
  }
}

// For a hosted code preview: throws with the explanation when it must not run on this database.
/** @param {Record<string, string | undefined>} [env] */
export async function guardPreviewDatabase(env = process.env) {
  if (env.VERCEL_ENV !== 'preview') return
  const url = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL
  if (!url) return
  const problem = await withDatabase(url, (client) => previewDatabaseProblem(url, client, env))
  if (problem) throw new Error(previewDatabaseMessages[problem])
}
