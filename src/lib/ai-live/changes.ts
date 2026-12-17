import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import {
  APIError,
  type CollectionSlug,
  type GlobalSlug,
  type Payload,
  type TypedUser,
} from 'payload'
import { describeChanges, type ActivityChange } from '../activity'
import { allUses, describeUses } from '../references'

// Changes by AI (Overview, and Admin → Changes by AI): what the live AI connection changed, why
// (its rationale), in batches (one task's writes), with readable before and after values and Undo.
// Undo only restores the fields the AI changed, and skips any a person has changed since, so it
// never discards later work. Undoing an addition removes the record, so it needs the person's
// confirmation, and is refused once anyone has saved it since the AI's last write, or while
// anything on the site still uses it.

const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle
export type AIChange = {
  id: number
  at: string
  actor: string
  action: 'create' | 'update' | 'upload'
  collection: string | null
  global: string | null
  doc_id: string | null
  title: string | null
  locale: string | null
  fields: string[]
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  undone_at: string | null
  undone_by: string | null
  rationale: string | null
  batch_id: string | null
  // The batch's name, when the task gave one (Optimise, or an AI connection's batchName).
  batch_name?: string | null
}
// Logged values come back from jsonb with their object keys reordered, so values are compared
// with keys sorted (and a missing value counts as null).
const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, sorted((value as Record<string, unknown>)[key])]),
        )
      : (value ?? null)
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))
const time = (value: unknown) => (value ? new Date(String(value)).getTime() : NaN)

// Whether the record was saved after the AI's last logged write to it (by a person, or by an undo).
// Entries logged before save times were recorded fall back to: saved more than a second after it
// was created.
export async function savedSinceAI(
  payload: Payload,
  change: Pick<AIChange, 'collection' | 'doc_id'>,
  current: { updatedAt?: unknown; createdAt?: unknown },
) {
  const { rows } = await db(payload).execute(
    sql`SELECT after->>'updatedAt' AS stamp FROM designos_ai_changes
      WHERE collection = ${change.collection} AND doc_id = ${change.doc_id}
      ORDER BY at DESC, id DESC LIMIT 1`,
  )
  const stamp = (rows[0] as { stamp: string | null } | undefined)?.stamp
  if (stamp) return time(current.updatedAt) !== time(stamp)
  return time(current.updatedAt) - time(current.createdAt) > 1000
}
const id = (value: string) => (/^\d+$/.test(value) ? Number(value) : value)

export type ListedAIChange = Omit<AIChange, 'before' | 'after'> & { diff: ActivityChange[] }

// Names a batch of AI changes (the first name given is kept).
export async function nameAIBatch(payload: Payload, id: string, name: string) {
  await db(payload).execute(
    sql`INSERT INTO designos_ai_batches (id, name) VALUES (${id}, ${name.slice(0, 120)})
      ON CONFLICT (id) DO NOTHING`,
  )
}

// The changes, newest first: since a time (the last Preview), or a page of all of them, or of one
// batch.
export async function listAIChanges(
  payload: Payload,
  since: string | null,
  limit = 50,
  before?: number,
  batch?: string,
): Promise<ListedAIChange[]> {
  const conditions = [sql`true`]
  if (since) conditions.push(sql`c.at > ${since}`)
  if (before) conditions.push(sql`c.id < ${before}`)
  if (batch) conditions.push(sql`c.batch_id = ${batch}`)
  const { rows } = await db(payload).execute(
    sql`SELECT c.id, c.at, c.actor, c.action, c.collection, c.global, c.doc_id, c.title, c.locale,
      c.fields, c.before, c.after, c.undone_at, c.undone_by, c.rationale, c.batch_id,
      b.name AS batch_name FROM designos_ai_changes c
      LEFT JOIN designos_ai_batches b ON b.id = c.batch_id
      WHERE ${sql.join(conditions, sql` AND `)} ORDER BY c.at DESC, c.id DESC LIMIT ${limit}`,
  )
  return (rows as AIChange[]).map(({ before: was, after: now, ...change }) => {
    const fields = change.global
      ? payload.config.globals.find((g) => g.slug === change.global)?.fields
      : payload.collections[change.collection as CollectionSlug]?.config.fields
    // Values as the activity log shows them; the save time is record-keeping, not a change.
    const { updatedAt: _a, ...after } = now || {}
    void _a
    return { ...change, diff: fields ? describeChanges(fields, was || {}, after) : [] }
  })
}

export async function undoAIChange(
  payload: Payload,
  person: TypedUser,
  changeID: number,
  confirmed: { confirmDelete?: boolean } = {},
) {
  if (person.role === 'ai') throw new APIError('Only a person can undo AI changes.', 403)
  const { rows } = await db(payload).execute(
    sql`SELECT * FROM designos_ai_changes WHERE id = ${changeID}`,
  )
  const change = rows[0] as AIChange | undefined
  if (!change) throw new APIError('That change was not found.', 404)
  if (change.undone_at) throw new APIError('That change was already undone.', 409)
  const options = {
    user: person,
    overrideAccess: false,
    depth: 0,
    context: { designosImport: true },
    ...(change.locale ? { locale: change.locale } : {}),
  } as const
  const restored: string[] = []
  const skipped: string[] = []
  if (change.action !== 'update') {
    // Undoing an addition removes the record (a person's delete permission applies).
    const target = { collection: change.collection!, id: id(change.doc_id!) }
    const current = (await payload.findByID({
      ...options,
      collection: target.collection as CollectionSlug,
      id: target.id,
      draft: true,
      disableErrors: true,
    } as never)) as unknown as Record<string, unknown> | null
    const name = `“${change.title || 'This record'}”`
    if (current && !confirmed.confirmDelete)
      throw new APIError(`Undoing this removes ${name}. Confirm to remove it.`, 428)
    if (current) {
      if (await savedSinceAI(payload, change, current))
        throw new APIError(
          `${name} has been changed since the AI added it, so undoing would discard that work. Delete it yourself if it should go.`,
          409,
        )
      const uses = await allUses(payload, target)
      if (uses.length)
        throw new APIError(
          `${name} is still used (${describeUses(uses)}). Remove it from there first, then undo.`,
          409,
        )
      await payload.delete({ ...options, collection: target.collection, id: target.id } as never)
    }
  } else {
    const current = (change.global
      ? await payload.findGlobal({
          ...options,
          slug: change.global as GlobalSlug,
          draft: true,
        } as never)
      : await payload.findByID({
          ...options,
          collection: change.collection as CollectionSlug,
          id: id(change.doc_id!),
          draft: true,
        } as never)) as unknown as Record<string, unknown>
    const data: Record<string, unknown> = {}
    for (const field of change.fields) {
      if (same(current[field], change.after?.[field])) {
        data[field] = change.before?.[field] ?? null
        restored.push(field)
      } else skipped.push(field)
    }
    if (restored.length) {
      if (change.global)
        await payload.updateGlobal({ ...options, slug: change.global as GlobalSlug, data } as never)
      else
        await payload.update({
          ...options,
          collection: change.collection as CollectionSlug,
          id: id(change.doc_id!),
          data,
          draft: current._status === 'draft',
        } as never)
    }
  }
  await db(payload)
    .execute(sql`UPDATE designos_ai_changes SET undone_at = now(), undone_by = ${person.email}
    WHERE id = ${changeID}`)
  return { restored, skipped }
}

export type UndoResult = {
  id: number
  title: string | null
  ok: boolean
  removed?: boolean
  restored?: string[]
  skipped?: string[]
  error?: string
}
// Undo all: newest first, each change on its own, so one that can't be undone (a person changed
// the record since, or it is still used) doesn't stop the rest. A record the AI added is removed
// once, which also takes back the AI's later edits to it (they are marked undone with it), and only
// when the person confirmed removing it.
export async function undoAIChanges(
  payload: Payload,
  person: TypedUser,
  ids: number[],
  options: { confirmDelete?: boolean } = {},
): Promise<UndoResult[]> {
  if (person.role === 'ai') throw new APIError('Only a person can undo AI changes.', 403)
  if (!Array.isArray(ids) || !ids.length) throw new APIError('Choose the changes to undo.', 400)
  if (ids.length > 200) throw new APIError('Undo at most 200 changes at a time.', 400)
  const wanted = [...new Set(ids.map(Number).filter(Number.isSafeInteger))]
  if (!wanted.length) throw new APIError('Choose the changes to undo.', 400)
  type Row = Pick<AIChange, 'id' | 'title' | 'action' | 'undone_at' | 'collection' | 'doc_id'>
  const { rows } = await db(payload).execute(
    sql`SELECT id, title, action, undone_at, collection, doc_id FROM designos_ai_changes
      WHERE id IN (${sql.join(
        wanted.map((id) => sql`${id}`),
        sql`, `,
      )}) ORDER BY at DESC, id DESC`,
  )
  const pending = (rows as Row[]).filter((row) => !row.undone_at)
  const record = (row: Row) => `${row.collection}:${row.doc_id}`
  const added = new Set(pending.filter((row) => row.action !== 'update').map(record))
  const results: UndoResult[] = []
  for (const row of pending) {
    // Edits to a record this selection added go with its removal.
    if (row.action === 'update' && added.has(record(row))) continue
    const id = Number(row.id)
    const later = pending.filter(
      (other) =>
        other.action === 'update' && row.action !== 'update' && record(other) === record(row),
    )
    try {
      const done = await undoAIChange(payload, person, id, options)
      results.push({ id, title: row.title, ok: true, removed: row.action !== 'update', ...done })
      if (later.length) {
        await db(payload).execute(sql`UPDATE designos_ai_changes
          SET undone_at = now(), undone_by = ${person.email}
          WHERE id IN (${sql.join(
            later.map((other) => sql`${Number(other.id)}`),
            sql`, `,
          )})`)
        for (const other of later)
          results.push({ id: Number(other.id), title: other.title, ok: true, removed: true })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not be undone.'
      results.push({ id, title: row.title, ok: false, error: message })
      for (const other of later)
        results.push({
          id: Number(other.id),
          title: other.title,
          ok: false,
          error: `Kept: it changes “${row.title || 'a record'}”, which was not removed.`,
        })
    }
  }
  return results
}
