import { createHash, hkdfSync, randomBytes } from 'node:crypto'
import pg from 'pg'

// The site's signing secret (PAYLOAD_SECRET): sessions, the AI connection's key, page-password
// cookies and Preview share links all depend on it.
//
// An explicit PAYLOAD_SECRET always wins (installer sites and local development set one per
// environment). Otherwise the secret lives in this site's own database (designos_secrets), made
// once and then kept, so rotating the database password no longer changes it. Sites used to
// derive it from the database address: on the first start after updating, an existing site stores
// that same value, so nobody is signed out and the AI connection keeps working. A new site stores a
// random one. Rotation: docs/OPERATIONS.md#secrets.

type Env = Record<string, string | undefined>
type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>

// The value sites derived before 1.0 (src/lib/env-defaults.mjs used to set it).
export function legacySecret(env: Env) {
  const seed = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.POSTGRES_URL
  return seed ? createHash('sha256').update(`design-os|payload|${seed}`).digest('base64url') : null
}

export async function storedSecret(query: Query, legacy: string | null) {
  await query(`CREATE TABLE IF NOT EXISTS designos_secrets (
    name varchar PRIMARY KEY,
    value varchar NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`)
  const read = async () =>
    (await query(`SELECT value FROM designos_secrets WHERE name = 'payload'`)).rows[0]?.value
  const found = await read()
  if (typeof found === 'string') return found
  const hasUsers = (await query(`SELECT to_regclass('public.users') IS NOT NULL AS has`)).rows[0]
    ?.has
  const existing = Boolean(hasUsers) && (await query('SELECT 1 FROM users LIMIT 1')).rows.length > 0
  const value = existing && legacy ? legacy : randomBytes(48).toString('base64url')
  // Two cold starts at once: the first insert wins and both use it.
  await query(
    `INSERT INTO designos_secrets (name, value) VALUES ('payload', $1) ON CONFLICT (name) DO NOTHING`,
    [value],
  )
  return String(await read())
}

// A code preview runs on a copy of the live database, secret included. It signs with its own
// secret derived from that one, so nothing it signs is accepted by the live site.
export function environmentSecret(stored: string, env: Env) {
  const vercel = env.VERCEL_ENV
  if (!vercel || vercel === 'production') return stored
  return Buffer.from(hkdfSync('sha256', stored, 'designos', `environment:${vercel}`, 48)).toString(
    'base64url',
  )
}

// Secrets the site may still read with (src/lib/keys.ts readKeys): the one kept from the last
// rotation (docs/OPERATIONS.md#secrets), and in a code preview the live site's own, since its copy
// of the database was sealed with it.
async function earlierSecrets(query: Query, stored: string, env: Env) {
  const previous = (
    await query(`SELECT value FROM designos_secrets WHERE name = 'payload-previous'`)
  ).rows[0]?.value
  return [
    ...(env.PAYLOAD_SECRET !== stored ? [stored] : []),
    ...(typeof previous === 'string' && previous ? [previous] : []),
  ]
}

export async function applySiteSecret(env: Env = process.env) {
  if (env.PAYLOAD_SECRET) return 'environment' as const
  const connectionString = env.DATABASE_URL
  if (!connectionString) return null
  const client = new pg.Client({ connectionString })
  await client.connect()
  try {
    const query: Query = (text, values) => client.query(text, values as unknown[])
    const stored = await storedSecret(query, legacySecret(env))
    env.PAYLOAD_SECRET = environmentSecret(stored, env)
    env.DESIGNOS_EARLIER_SECRETS = JSON.stringify(await earlierSecrets(query, stored, env))
  } finally {
    await client.end()
  }
  return 'database' as const
}
