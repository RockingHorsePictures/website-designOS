import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { APIError, type Payload } from 'payload'
import { canEdit } from './roles'
import { siteState } from './site-state'

// Comments on the Preview (owner decision: signed-in people only). Anyone signed in to the admin,
// reviewers included, can comment on a Preview page, optionally quoting the words they mean.
// People who edit (and the comment's author) resolve and reopen; authors and administrators
// delete. AI accounts neither read nor write them. Each comment records the Preview version it was
// made on, so later readers know which version it was about.
export type PreviewComment = {
  id: number
  at: string
  author: string
  mine: boolean
  path: string
  releaseId: number | null
  quote: string | null
  body: string
  resolvedAt: string | null
  resolvedBy: string | null
  canResolve: boolean
  canDelete: boolean
}
type Person = { id: number | string; role?: string | null; email?: string; name?: string | null }

const maxBody = 2000
const maxQuote = 300
const adapter = (payload: Payload) => payload.db as unknown as PostgresAdapter
const nameOf = (user: Person) => (user.name || '').trim() || user.email || 'Someone'

// A page's address in Preview, without the /preview prefix: "/", "/about", "/fr/services/x".
export function commentPath(address: string) {
  let path: string
  try {
    path = new URL(address, 'http://site').pathname
  } catch {
    return null
  }
  if (path.length > 500 || !address.startsWith('/')) return null
  path = path.replace(/^\/preview(?=\/|$)/, '') || '/'
  return path.length > 1 ? path.replace(/\/$/, '') : path
}

function person(user: Person | null | undefined): Person {
  if (!user || user.role === 'ai') throw new APIError('Sign in to comment on the Preview.', 401)
  return user
}

const row = (user: Person, r: Record<string, unknown>): PreviewComment => {
  const mine = String(r.author_id) === String(user.id)
  return {
    id: Number(r.id),
    at: new Date(String(r.at)).toISOString(),
    author: String(r.author),
    mine,
    path: String(r.path),
    releaseId: r.release_id == null ? null : Number(r.release_id),
    quote: (r.quote as string) || null,
    body: String(r.body),
    resolvedAt: r.resolved_at ? new Date(String(r.resolved_at)).toISOString() : null,
    resolvedBy: (r.resolved_by as string) || null,
    canResolve: mine || canEdit(user),
    canDelete: mine || user.role === 'admin',
  }
}

export async function listPreviewComments(
  payload: Payload,
  someone: Person | null | undefined,
  query: { path?: string | null; status?: 'open' | 'resolved' | 'all'; before?: number },
) {
  const user = person(someone)
  const conditions = [sql`true`]
  if (query.path) {
    const path = commentPath(query.path)
    if (!path) throw new APIError('That isn’t a page address.', 400)
    conditions.push(sql`path = ${path}`)
  }
  if (query.status === 'open') conditions.push(sql`resolved_at IS NULL`)
  if (query.status === 'resolved') conditions.push(sql`resolved_at IS NOT NULL`)
  if (query.before) conditions.push(sql`id < ${query.before}`)
  const limit = 100
  const { rows } = await adapter(payload).drizzle.execute(
    sql`SELECT * FROM designos_preview_comments WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY id DESC LIMIT ${limit + 1}`,
  )
  const comments = (rows as Record<string, unknown>[]).slice(0, limit).map((r) => row(user, r))
  return { comments, next: rows.length > limit ? comments[comments.length - 1].id : null }
}

export async function addPreviewComment(
  payload: Payload,
  someone: Person | null | undefined,
  input: { path?: unknown; body?: unknown; quote?: unknown },
) {
  const user = person(someone)
  const path = typeof input.path === 'string' ? commentPath(input.path) : null
  if (!path) throw new APIError('That isn’t a page address.', 400)
  const body = typeof input.body === 'string' ? input.body.trim() : ''
  if (!body) throw new APIError('Write a comment first.', 400)
  if (body.length > maxBody) throw new APIError(`Keep comments under ${maxBody} characters.`, 400)
  const quote =
    typeof input.quote === 'string' && input.quote.trim()
      ? input.quote.trim().replace(/\s+/g, ' ').slice(0, maxQuote)
      : null
  const releaseId = (await siteState(payload)).preview?.id ?? null
  const { rows } = await adapter(payload).drizzle.execute(
    sql`INSERT INTO designos_preview_comments (author_id, author, path, release_id, quote, body)
      VALUES (${Number(user.id)}, ${nameOf(user)}, ${path}, ${releaseId}, ${quote}, ${body})
      RETURNING *`,
  )
  return row(user, rows[0] as Record<string, unknown>)
}

async function find(payload: Payload, id: unknown) {
  const key = Number(id)
  if (!Number.isInteger(key) || key < 1) throw new APIError('Choose a comment.', 400)
  const { rows } = await adapter(payload).drizzle.execute(
    sql`SELECT * FROM designos_preview_comments WHERE id = ${key}`,
  )
  if (!rows.length) throw new APIError('That comment has been deleted.', 404)
  return rows[0] as Record<string, unknown>
}

export async function resolvePreviewComment(
  payload: Payload,
  someone: Person | null | undefined,
  id: unknown,
  resolved: boolean,
) {
  const user = person(someone)
  const existing = row(user, await find(payload, id))
  if (!existing.canResolve)
    throw new APIError('Only its author or someone who edits the site can resolve this.', 403)
  const { rows } = await adapter(payload).drizzle.execute(
    resolved
      ? sql`UPDATE designos_preview_comments SET resolved_at = now(), resolved_by = ${nameOf(user)}
          WHERE id = ${existing.id} RETURNING *`
      : sql`UPDATE designos_preview_comments SET resolved_at = NULL, resolved_by = NULL
          WHERE id = ${existing.id} RETURNING *`,
  )
  return row(user, rows[0] as Record<string, unknown>)
}

export async function deletePreviewComment(
  payload: Payload,
  someone: Person | null | undefined,
  id: unknown,
) {
  const user = person(someone)
  const existing = row(user, await find(payload, id))
  if (!existing.canDelete)
    throw new APIError('Only its author or an administrator can delete this.', 403)
  await adapter(payload).drizzle.execute(
    sql`DELETE FROM designos_preview_comments WHERE id = ${existing.id}`,
  )
  return { ok: true }
}
