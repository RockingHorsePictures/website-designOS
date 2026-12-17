import { createHash } from 'node:crypto'
import type { Payload } from 'payload'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'

// Server errors (owner decision 2026-12-17): Next's onRequestError (src/instrumentation.ts) records
// each error in this site's own database, grouped by kind, route and message, with a count and
// when it was first and last seen. Overview lists them and editors and administrators get a
// notification when a new one appears, or a fixed one comes back. When SENTRY_DSN is set the
// error also goes to Sentry. Nothing about the visitor is kept: no headers, cookies, query string
// or address. Groups not seen for 90 days are removed.

export const errorRetentionDays = 90
const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle

export type ErrorReport = {
  message: string
  name: string
  digest: string | null
  stack: string | null
  method: string
  path: string
  route: string
  kind: string
}

export type ErrorGroup = {
  id: number
  message: string
  name: string
  route: string
  kind: string
  path: string
  count: number
  firstSeen: string
  lastSeen: string
  fixedAt: string | null
  reopenedAt: string | null
}

// What is kept of an error: its kind and message (cut to 500 characters, with long numbers, ids
// and email addresses masked so one fault makes one group), and the path without its query.
export function errorReport(
  error: unknown,
  request: { path?: string; method?: string },
  context: { routePath?: string; routeType?: string },
): ErrorReport {
  const err = error instanceof Error ? error : null
  const digest =
    typeof error === 'object' && error !== null && 'digest' in error
      ? String((error as { digest: unknown }).digest).slice(0, 100)
      : null
  return {
    message: (err ? err.message : String(error)).slice(0, 500) || '(no message)',
    name: (err?.name || 'Error').slice(0, 100),
    digest,
    stack: err?.stack ? err.stack.split('\n').slice(0, 12).join('\n').slice(0, 2000) : null,
    method: String(request.method || 'GET').slice(0, 10),
    path: String(request.path || '/')
      .split('?')[0]
      .slice(0, 300),
    route: String(context.routePath || '').slice(0, 300),
    kind: String(context.routeType || 'render').slice(0, 20),
  }
}

export const maskVariable = (text: string) =>
  text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
    .replace(/\b\d{4,}\b/g, '<n>')

export function errorFingerprint(report: Pick<ErrorReport, 'kind' | 'route' | 'name' | 'message'>) {
  return createHash('sha256')
    .update([report.kind, report.route, report.name, maskVariable(report.message)].join('\n'))
    .digest('hex')
    .slice(0, 32)
}

// Adds the error to its group, or starts one. A group marked fixed that happens again is reopened.
export async function recordError(payload: Payload, report: ErrorReport, now = new Date()) {
  const message = maskVariable(report.message)
  await db(payload).execute(sql`
    INSERT INTO designos_errors
      (fingerprint, name, message, route, kind, method, path, digest, stack, first_seen, last_seen)
    VALUES (${errorFingerprint(report)}, ${report.name}, ${message}, ${report.route}, ${report.kind},
      ${report.method}, ${maskVariable(report.path)}, ${report.digest}, ${report.stack}, ${now}, ${now})
    ON CONFLICT (fingerprint) DO UPDATE SET
      count = designos_errors.count + 1,
      last_seen = EXCLUDED.last_seen,
      path = EXCLUDED.path,
      digest = EXCLUDED.digest,
      stack = EXCLUDED.stack,
      reopened_at = CASE WHEN designos_errors.fixed_at IS NOT NULL THEN EXCLUDED.last_seen
        ELSE designos_errors.reopened_at END,
      fixed_at = NULL
  `)
}

const toGroup = (row: Record<string, unknown>): ErrorGroup => ({
  id: Number(row.id),
  message: String(row.message),
  name: String(row.name),
  route: String(row.route),
  kind: String(row.kind),
  path: String(row.path),
  count: Number(row.count),
  firstSeen: new Date(String(row.first_seen)).toISOString(),
  lastSeen: new Date(String(row.last_seen)).toISOString(),
  fixedAt: row.fixed_at ? new Date(String(row.fixed_at)).toISOString() : null,
  reopenedAt: row.reopened_at ? new Date(String(row.reopened_at)).toISOString() : null,
})

// Groups seen in the last `days`, most recent first; open ones before fixed ones.
export async function errorGroups(payload: Payload, days = 7, now = new Date(), limit = 20) {
  const since = new Date(now.getTime() - days * 24 * 3600 * 1000)
  const { rows } = await db(payload).execute(sql`
    SELECT * FROM designos_errors WHERE last_seen > ${since}
    ORDER BY (fixed_at IS NULL) DESC, last_seen DESC LIMIT ${limit}`)
  const { rows: total } = await db(payload).execute(sql`
    SELECT count(*)::int AS groups, coalesce(sum(count), 0)::int AS errors
    FROM designos_errors WHERE last_seen > ${since} AND fixed_at IS NULL`)
  return {
    days,
    open: Number(total[0]?.groups ?? 0),
    errors: Number(total[0]?.errors ?? 0),
    groups: (rows as Record<string, unknown>[]).map(toGroup),
  }
}

// New or reopened groups since a time, for notifications.
export async function errorsSince(payload: Payload, since: string, limit: number) {
  const { rows } = await db(payload).execute(sql`
    SELECT * FROM designos_errors
    WHERE fixed_at IS NULL AND (first_seen > ${since} OR reopened_at > ${since})
    ORDER BY greatest(first_seen, coalesce(reopened_at, first_seen)) DESC LIMIT ${limit}`)
  return (rows as Record<string, unknown>[]).map(toGroup)
}

export async function markErrorFixed(payload: Payload, id: number, now = new Date()) {
  const { rows } = await db(payload).execute(sql`
    UPDATE designos_errors SET fixed_at = ${now} WHERE id = ${id} RETURNING id`)
  return rows.length > 0
}

export async function pruneErrors(payload: Payload, now = new Date()) {
  const before = new Date(now.getTime() - errorRetentionDays * 24 * 3600 * 1000)
  await db(payload).execute(sql`DELETE FROM designos_errors WHERE last_seen < ${before}`)
}

// Sentry, when SENTRY_DSN is set: one event per error, sent straight to its ingest API (no SDK).
// https://develop.sentry.dev/sdk/data-model/envelopes/
export function sentryRequest(
  dsn: string,
  report: ErrorReport,
  env: Record<string, string | undefined>,
  now = new Date(),
  eventId = createHash('sha256')
    .update(`${now.toISOString()}${Math.random()}`)
    .digest('hex')
    .slice(0, 32),
) {
  const url = new URL(dsn)
  const projectId = url.pathname.replace(/^\/+|\/+$/g, '')
  if (url.protocol !== 'https:' || !url.username || !/^\d+$/.test(projectId)) return null
  const event = {
    event_id: eventId,
    timestamp: now.toISOString(),
    platform: 'node',
    level: 'error',
    environment: env.SITE_ENV || 'local',
    release: env.VERCEL_GIT_COMMIT_SHA || undefined,
    transaction: report.route || report.path,
    tags: { kind: report.kind, method: report.method, digest: report.digest ?? undefined },
    exception: {
      values: [{ type: report.name, value: report.message }],
    },
    extra: { stack: report.stack ?? undefined, path: report.path },
  }
  const body = [
    JSON.stringify({ event_id: eventId, sent_at: now.toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n')
  return {
    url: `${url.origin}/api/${projectId}/envelope/`,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${url.username}, sentry_client=design-os/1.0`,
      },
      body,
    },
  }
}
