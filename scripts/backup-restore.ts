// Restore drill (docs/OPERATIONS.md#backups): opens a backup with the owner's private key and
// restores it into a separate, empty database, then reports what it restored. It never touches
// the live database: it stops on a database that holds the live site's record, and on one with
// content in it.
//
//   DATABASE_URL=<a new empty database> npm run backup:restore -- --key-file <private key file> \
//     [--from db/daily/2026-12-18.dosbk | --file ./downloaded.dosbk] [--check]
//
// With --from it reads the backup store (DESIGNOS_BACKUP_BLOB_TOKEN, or DESIGNOS_BACKUP_DIR);
// without --from or --file it takes the newest daily backup. --check only opens and counts the
// backup, without a database.
import { createReadStream, readFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { PassThrough, type Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import { parseArgs } from 'node:util'
import pg from 'pg'
import { backupPrivateKey, decryptStream } from '../src/lib/backup/crypto'
import { dumpFormat, dumpLines, restoreDump } from '../src/lib/backup/dump'
import { backupStore } from '../src/lib/backup/store'
import { isProductionDatabase } from '../src/lib/database-identity.mjs'

const { values } = parseArgs({
  options: {
    'key-file': { type: 'string' },
    from: { type: 'string' },
    file: { type: 'string' },
    check: { type: 'boolean', default: false },
  },
})

async function source(): Promise<{ name: string; stream: Readable }> {
  if (values.file) return { name: values.file, stream: createReadStream(values.file) }
  const store = backupStore()
  if (!store)
    throw new Error('Set DESIGNOS_BACKUP_BLOB_TOKEN (or DESIGNOS_BACKUP_DIR), or give --file.')
  const name =
    values.from ||
    (await store.list('db/daily/'))
      .map((f) => f.pathname)
      .sort()
      .at(-1)
  if (!name) throw new Error('The backup store has no daily backups yet.')
  const stream = await store.get(name)
  if (!stream) throw new Error(`The backup store has no ${name}.`)
  return { name, stream }
}

async function main() {
  if (!values['key-file']) throw new Error('Give the private key file: --key-file <file>.')
  const key = backupPrivateKey(readFileSync(values['key-file'], 'utf8'))
  const { name, stream } = await source()
  const plain = new PassThrough()
  const opened = pipeline(stream, decryptStream(key), createGunzip(), plain)

  if (values.check) {
    const counts: Record<string, number> = {}
    let table = ''
    let header: unknown = null
    let ended = false
    for await (const line of dumpLines(plain)) {
      if (line[0] === dumpFormat) header = line[1]
      else if (line[0] === 'table') counts[(table = String(line[1]))] = 0
      else if (line[0] === 'row') counts[table]++
      else if (line[0] === 'end') ended = true
    }
    await opened
    if (!header || !ended) throw new Error('The backup is incomplete.')
    console.log(`✓ ${name} opens: ${JSON.stringify(header)}`)
    console.log(
      `  ${Object.keys(counts).length} tables, ${Object.values(counts).reduce((a, b) => a + b, 0)} rows`,
    )
    return
  }

  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Set DATABASE_URL to a new, empty database to restore into.')
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    if (await isProductionDatabase(url, client))
      throw new Error(
        'This database holds the live site’s record. Restore into a new database instead.',
      )
    const { rows } = await client.query<{ n: string }>(
      `SELECT count(*) AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'users'`,
    )
    if (rows[0].n !== '0') {
      const { rows: people } = await client.query<{ n: string }>(`SELECT count(*) AS n FROM users`)
      if (people[0].n !== '0')
        throw new Error('This database already has content. Restore into a new, empty database.')
    }
    const result = await restoreDump(client as unknown as pg.PoolClient, dumpLines(plain))
    await opened
    const total = Object.values(result.tables).reduce((a, b) => a + b, 0)
    console.log(
      `✓ Restored ${name} (Design OS ${result.header.version}, taken ${result.header.createdAt})`,
    )
    console.log(`  ${Object.keys(result.tables).length} tables, ${total} rows.`)
    if (result.skipped.length)
      console.log(`  Left out tables this version no longer has: ${result.skipped.join(', ')}`)
    console.log(
      '  Next: point a preview of the site at this database and check the admin, pages and media.',
    )
  } finally {
    await client.end()
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(`✗ ${(error as Error).message}`)
    process.exit(1)
  },
)
