import type { ClientBase, Pool } from 'pg'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'

// A logical dump of the site's database: every table in its schema, from one consistent snapshot,
// as JSON lines (no pg_dump needed, so it runs in a hosted function):
//   ["design-os-backup-v1", { createdAt, version, commit, site, migrations }]
//   ["table", name, columns]   then one ["row", {...}] per row
//   ["end", { tables: { name: rows } }]
// Restoring needs the schema first (the site's own migrations), so a restore runs on a database
// migrated by the same Design OS version (or a later one: migrations only add).

export const dumpFormat = 'design-os-backup-v1'

export type DumpHeader = {
  createdAt: string
  version: string
  commit: string | null
  site: string | null
  migrations: string[]
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`

export async function* dumpDatabase(
  pool: Pool,
  header: Omit<DumpHeader, 'migrations'>,
  batch = 1000,
): AsyncGenerator<string> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY')
    const { rows: tables } = await client.query<{ name: string }>(
      `SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename`,
    )
    const migrations = tables.some((t) => t.name === 'payload_migrations')
      ? (
          await client.query<{ name: string }>(`SELECT name FROM payload_migrations ORDER BY id`)
        ).rows.map((r) => r.name)
      : []
    yield JSON.stringify([dumpFormat, { ...header, migrations }]) + '\n'
    const counts: Record<string, number> = {}
    for (const { name } of tables) {
      const { rows: columns } = await client.query<{ name: string }>(
        `SELECT column_name AS name FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = $1 AND is_generated = 'NEVER'
         ORDER BY ordinal_position`,
        [name],
      )
      yield JSON.stringify(['table', name, columns.map((c) => c.name)]) + '\n'
      await client.query(
        `DECLARE backup_rows NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS row FROM ${ident(name)} t`,
      )
      let count = 0
      for (;;) {
        const { rows } = await client.query<{ row: string }>(`FETCH ${batch} FROM backup_rows`)
        if (!rows.length) break
        count += rows.length
        yield rows.map((r) => `["row",${r.row}]\n`).join('')
      }
      await client.query('CLOSE backup_rows')
      counts[name] = count
    }
    yield JSON.stringify(['end', { tables: counts }]) + '\n'
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export type Line = [string, ...unknown[]]

export async function* dumpLines(input: Readable): AsyncGenerator<Line> {
  for await (const text of createInterface({ input, crlfDelay: Infinity })) {
    if (text) yield JSON.parse(text) as Line
  }
}

export type RestoreResult = {
  header: DumpHeader
  tables: Record<string, number>
  skipped: string[]
}

// Loads a dump into a database that has the site's schema (run the migrations first). Everything
// happens in one transaction: on any failure the database is left as it was. Foreign keys are
// set aside while loading and put back after, which also checks the backup is consistent.
export async function restoreDump(
  client: ClientBase,
  lines: AsyncIterable<Line>,
  batch = 500,
): Promise<RestoreResult> {
  const iterator = lines[Symbol.asyncIterator]()
  const first = await iterator.next()
  if (first.done || first.value[0] !== dumpFormat)
    throw new Error('This is not a Design OS database backup.')
  const header = first.value[1] as DumpHeader

  const { rows: existing } = await client.query<{ name: string }>(
    `SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema()`,
  )
  const present = new Set(existing.map((t) => t.name))
  if (!present.has('payload_migrations'))
    throw new Error('Run the site’s migrations on this database first (npm run migrate).')
  const { rows: applied } = await client.query<{ name: string }>(
    `SELECT name FROM payload_migrations`,
  )
  const known = new Set(applied.map((r) => r.name))
  const missing = header.migrations.filter((name) => !known.has(name))
  if (missing.length)
    throw new Error(
      `This backup is from a newer Design OS (${header.version}); it needs the migrations ${missing.join(', ')}. Restore with that version.`,
    )

  await client.query('BEGIN')
  try {
    const { rows: keys } = await client.query<{ table: string; name: string; definition: string }>(
      `SELECT conrelid::regclass::text AS table, conname AS name, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint WHERE contype = 'f' AND connamespace = current_schema()::regnamespace`,
    )
    for (const key of keys)
      await client.query(`ALTER TABLE ${key.table} DROP CONSTRAINT ${ident(key.name)}`)

    // The target keeps its own migration records: they describe its schema.
    const restorable = [...present].filter((t) => t !== 'payload_migrations')
    if (restorable.length)
      await client.query(`TRUNCATE ${restorable.map(ident).join(', ')} RESTART IDENTITY`)

    const tables: Record<string, number> = {}
    const skipped: string[] = []
    let table: string | null = null
    let columns: string[] = []
    let pending: string[] = []
    let ended: Record<string, number> | null = null

    const flush = async () => {
      if (!table || !pending.length) return
      const list = columns.map(ident).join(', ')
      await client.query(
        `INSERT INTO ${ident(table)} (${list}) OVERRIDING SYSTEM VALUE
         SELECT ${list} FROM json_populate_recordset(NULL::${ident(table)}, $1::json)`,
        [`[${pending.join(',')}]`],
      )
      tables[table] = (tables[table] ?? 0) + pending.length
      pending = []
    }

    for (;;) {
      const next = await iterator.next()
      if (next.done) break
      const line = next.value
      if (line[0] === 'row') {
        if (table) {
          pending.push(JSON.stringify(line[1]))
          if (pending.length >= batch) await flush()
        }
      } else if (line[0] === 'table') {
        await flush()
        const name = String(line[1])
        if (name === 'payload_migrations' || !present.has(name)) {
          // The migration records, or a table this database lacks: an empty one is left out,
          // one with rows refuses the restore below rather than drop them.
          if (name !== 'payload_migrations') skipped.push(name)
          table = null
          continue
        }
        const { rows } = await client.query<{ name: string }>(
          `SELECT column_name AS name FROM information_schema.columns
           WHERE table_schema = current_schema() AND table_name = $1 AND is_generated = 'NEVER'`,
          [name],
        )
        const here = new Set(rows.map((r) => r.name))
        table = name
        columns = (line[2] as string[]).filter((c) => here.has(c))
        tables[name] = 0
      } else if (line[0] === 'end') {
        await flush()
        ended = (line[1] as { tables: Record<string, number> }).tables
        break
      }
    }
    if (!ended) throw new Error('The backup is incomplete: it stops before its end.')
    const lost = skipped.filter((name) => (ended?.[name] ?? 0) > 0)
    if (lost.length)
      throw new Error(
        `This database has no table ${lost.map((name) => `${name} (${ended?.[name]} rows)`).join(', ')}, which the backup has. Run this version’s migrations (npm run migrate), or restore with the version that made the backup.`,
      )
    for (const [name, rows] of Object.entries(ended))
      if (name !== 'payload_migrations' && present.has(name) && tables[name] !== rows)
        throw new Error(
          `The backup's table ${name} should have ${rows} rows; ${tables[name]} loaded.`,
        )

    for (const key of keys)
      await client.query(
        `ALTER TABLE ${key.table} ADD CONSTRAINT ${ident(key.name)} ${key.definition}`,
      )

    // Counters continue after the restored rows: every sequence a column of this schema owns
    // (serial and identity columns alike).
    const { rows: serials } = await client.query<{ table: string; column: string; seq: string }>(
      `SELECT t.relname AS table, a.attname AS column, s.oid::regclass::text AS seq
       FROM pg_class s
       JOIN pg_depend d ON d.objid = s.oid AND d.classid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
       JOIN pg_class t ON t.oid = d.refobjid
       JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
       WHERE s.relkind = 'S' AND t.relnamespace = current_schema()::regnamespace`,
    )
    for (const s of serials)
      await client.query(
        `SELECT setval($1, COALESCE((SELECT max(${ident(s.column)}) FROM ${ident(s.table)}), 0) + 1, false)`,
        [s.seq],
      )

    await client.query('COMMIT')
    return { header, tables, skipped }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  }
}
