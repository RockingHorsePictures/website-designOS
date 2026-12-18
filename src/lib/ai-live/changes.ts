import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import {
  APIError,
  type CollectionSlug,
  type GlobalSlug,
  type Payload,
  type TypedUser,
} from 'payload'
import { allUses, describeUses } from '../references'

// Overview → Changes by AI: what the live AI connection changed, and Undo. Undo only restores the
// fields the AI changed, and skips any a person has changed since, so it never discards later work.
// Undoing an addition removes the record, so it is refused once anyone has saved it since the AI's
// last write, or while anything on the site still uses it.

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
}
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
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

export async function listAIChanges(payload: Payload, since: string | null, limit = 50) {
  const { rows } = await db(payload).execute(
    since
      ? sql`SELECT id, at, actor, action, collection, global, doc_id, title, locale, fields, undone_at, undone_by FROM designos_ai_changes WHERE at > ${since} ORDER BY at DESC LIMIT ${limit}`
      : sql`SELECT id, at, actor, action, collection, global, doc_id, title, locale, fields, undone_at, undone_by FROM designos_ai_changes ORDER BY at DESC LIMIT ${limit}`,
  )
  return rows as Omit<AIChange, 'before' | 'after'>[]
}

export async function undoAIChange(payload: Payload, person: TypedUser, changeID: number) {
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
