// The preview database check against a real database: a hosted code preview refuses to start on a
// database with no record of the live site, refuses the live database itself, and starts on a
// copy (a database whose record names another server). Uses a disposable local database; the
// record is removed afterwards.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { guardPreviewDatabase, recordProductionDatabase, withDatabase, previewDatabaseMessages } =
  await import('../src/lib/database-identity.mjs')
const url = process.env.DATABASE_URL!
const preview = { VERCEL_ENV: 'preview', DATABASE_URL: url, VERCEL_GIT_REPO_OWNER: 'acme' }
const clear = () =>
  withDatabase(url, (client) => client.query(`DROP TABLE IF EXISTS designos_database_identity`))

before(() => clear())
after(() => clear().catch(() => undefined))
// Cases run in order and build on each other.

test('a preview on a database with no record of the live site stops', async () => {
  await assert.rejects(guardPreviewDatabase(preview), { message: previewDatabaseMessages.unproven })
})

test('a preview on the live database stops', async () => {
  await withDatabase(url, (client) => recordProductionDatabase(url, client))
  await assert.rejects(guardPreviewDatabase(preview), { message: previewDatabaseMessages.live })
})

test('a preview on a copy of the database starts', async () => {
  // A Neon branch copies the record but runs on another server.
  await withDatabase(url, (client) =>
    client.query(`UPDATE designos_database_identity SET fingerprint = 'another-server'`),
  )
  await guardPreviewDatabase(preview)
})

test('a preview that cannot reach its database does not start', async () => {
  await assert.rejects(
    guardPreviewDatabase({ ...preview, DATABASE_URL: 'postgres://u:p@127.0.0.1:1/none' }),
  )
})
