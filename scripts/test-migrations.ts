import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import pg from 'pg'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { withMigrationLock } = await import('./migration-lock.mjs')
const { migrationFiles, pendingMigrations } = await import('./production-migrations.mjs')

// 1. Every migration in the repository is expand-only, or declares itself destructive.
const check = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-migrations.ts'], {
  encoding: 'utf8',
})
assert.equal(check.status, 0, check.stderr || check.stdout)

// 2. Two deployments never migrate at once: the second waits for the first, and gives up with a
// clear message when the first takes too long.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
const first = new pg.Client({ connectionString: url })
const second = new pg.Client({ connectionString: url })
await first.connect()
await second.connect()
try {
  const order: string[] = []
  const said: string[] = []
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const one = withMigrationLock(first, async () => {
    order.push('first starts')
    await held
    order.push('first ends')
  })
  await new Promise((resolve) => setTimeout(resolve, 100))
  const two = withMigrationLock(second, async () => void order.push('second runs'), {
    pollMs: 50,
    log: (line: string) => said.push(line),
  })
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.deepEqual(order, ['first starts'], 'the second deployment waits')
  assert.match(said[0], /Another deployment is applying database migrations/)
  release()
  await Promise.all([one, two])
  assert.deepEqual(order, ['first starts', 'first ends', 'second runs'])

  let releaseAgain = () => {}
  const stuck = withMigrationLock(
    first,
    () => new Promise<void>((resolve) => (releaseAgain = resolve)),
  )
  await new Promise((resolve) => setTimeout(resolve, 100))
  await assert.rejects(
    withMigrationLock(second, async () => {}, { timeoutMs: 200, pollMs: 50, log: () => {} }),
    /applying database migrations for too long/,
  )
  releaseAgain()
  await stuck
  // A failed migration releases the lock for the next deployment.
  await assert.rejects(
    withMigrationLock(first, async () => {
      throw new Error('migration failed')
    }),
    /migration failed/,
  )
  await withMigrationLock(second, async () => {}, { timeoutMs: 200, pollMs: 50 })

  // 3. Production backs up and checks only when there is something to migrate: a migrated
  // database has nothing pending, and a new release's migration is.
  const files = migrationFiles()
  assert(files.length > 20 && files.every((f) => f.source.includes('export async function up')))
  assert.deepEqual(await pendingMigrations(first, files), [])
  const next = { name: '29991231_000000_next', source: '' }
  assert.deepEqual(
    (await pendingMigrations(first, [...files, next])).map((f: { name: string }) => f.name),
    [next.name],
  )

  // 4. Team members' addresses (team_slugs) are made from their names when the column arrives:
  // accents dropped, repeats made unique, an empty result given one, and nothing else changed.
  // Replayed inside a transaction that is rolled back.
  await first.query('BEGIN')
  try {
    await first.query('DROP INDEX "team_members_slug_idx"')
    await first.query('ALTER TABLE "team_members" DROP COLUMN "slug"')
    const people = ['José Álvarez', 'José Alvarez', '!!!']
    const ids: number[] = []
    for (const name of people)
      ids.push(
        (
          await first.query(
            `INSERT INTO "team_members" (name, updated_at, created_at) VALUES ($1, now(), now()) RETURNING id`,
            [name],
          )
        ).rows[0].id,
      )
    const { drizzle } = await import('drizzle-orm/node-postgres')
    const { up } = await import('../src/migrations/20261217_075207_team_slugs')
    await up({ db: drizzle(first) } as never)
    const { rows } = await first.query(
      'SELECT id, name, slug FROM "team_members" WHERE id = ANY($1) ORDER BY id',
      [ids],
    )
    assert.deepEqual(
      rows.map((r) => r.slug),
      ['jose-alvarez', `jose-alvarez-${ids[1]}`, `person-${ids[2]}`],
    )
    assert.deepEqual(
      rows.map((r) => r.name),
      people,
    )
    // Unique from now on.
    await assert.rejects(
      first.query('UPDATE "team_members" SET slug = $1 WHERE id = $2', ['jose-alvarez', ids[2]]),
    )
  } finally {
    await first.query('ROLLBACK')
  }

  console.log(
    'PASS: migrations are expand-only or declared destructive; one deployment migrates at a time, a waiting one times out clearly, and a failure releases the lock; pending migrations are found; team members get unique addresses from their names.',
  )
} finally {
  await first.end()
  await second.end()
}
