import type { CollectionConfig, Payload, PayloadRequest } from 'payload'
import { clientIP } from '../rate-limit'
import type { AuditAction } from './actions'

export type { AuditAction } from './actions'

type Actor = { id?: number | string; email?: string | null; role?: string | null } | null
export type AuditEntry = {
  action: AuditAction
  // One readable sentence: what happened, to what. No secrets, no enquiry contents.
  summary: string
  // Who did it (defaults to the request's signed-in person; none means the server itself).
  actor?: Actor
  // Done by someone not signed in (a refused sign-in), rather than by the server.
  anonymous?: boolean
  target?: { collection?: string; id?: number | string }
  detail?: Record<string, unknown>
  headers?: Headers
  // A change every administrator should hear about (src/lib/security-alerts.ts).
  alert?: boolean
}

export const auditRetentionDays = 365
const pruneEvery = 60 * 60 * 1000
let lastPrune = 0

// Records one entry. With `req`, the entry joins the request's transaction: it is kept only if the
// change is (and a failure to write it fails the change). Without a transaction a failure is
// logged and the action goes ahead, so a sign-in never fails because of the log.
export async function audit(payload: Payload, entry: AuditEntry, req?: PayloadRequest) {
  const actor = entry.actor === undefined ? (req?.user as Actor | undefined) : entry.actor
  const headers = entry.headers || req?.headers
  // Only an address the hosting platform vouches for (see clientIP); otherwise none.
  const ip = headers ? clientIP(headers) : null
  const data = {
    action: entry.action,
    summary: entry.summary.slice(0, 500),
    actorEmail: actor?.email || null,
    actorRole: actor?.role || (actor ? null : entry.anonymous ? 'not signed in' : 'server'),
    actorId: typeof actor?.id === 'number' ? actor.id : null,
    targetCollection: entry.target?.collection || null,
    targetId: entry.target?.id === undefined ? null : String(entry.target.id),
    ip: ip && ip !== 'direct' && ip !== 'unknown' ? ip.slice(0, 64) : null,
    detail: entry.detail || null,
    alert: Boolean(entry.alert),
  }
  try {
    await payload.create({
      collection: 'audit-log',
      overrideAccess: true,
      depth: 0,
      data: data as never,
      ...(req ? { req } : {}),
    })
  } catch (error) {
    if (req?.transactionID) throw error
    payload.logger.error({ err: error, msg: `Audit log entry not written: ${entry.summary}` })
  }
  if (Date.now() - lastPrune > pruneEvery) {
    lastPrune = Date.now()
    await pruneAuditLog(payload).catch((error) =>
      payload.logger.error({ err: error, msg: 'Old audit log entries could not be removed.' }),
    )
  }
}

// Entries older than the retention period are removed (at most hourly, when a new one is written).
export async function pruneAuditLog(payload: Payload, now = new Date()) {
  const cutoff = new Date(now.getTime() - auditRetentionDays * 24 * 60 * 60 * 1000)
  await payload.db.deleteMany({
    collection: 'audit-log',
    where: { createdAt: { less_than: cutoff.toISOString() } },
  })
}

// Collections whose deletions are not recorded: the log itself and internal counters.
const unaudited = new Set(['audit-log', 'ai-usage', 'session-details', 'site-health-runs'])
// Collections whose titles may hold personal data: recorded by number only.
const byNumberOnly = new Set(['form-submissions'])
// Names for collections without a singular label.
const names: Record<string, string> = {
  pages: 'page',
  services: 'service',
  clients: 'client',
  media: 'media file',
  'site-releases': 'site release',
  redirects: 'redirect',
  users: 'account',
}

// How an entry names a record: “page #12 “About us”” (enquiries by number only).
export function recordName(
  collection: Pick<CollectionConfig, 'slug' | 'labels' | 'admin'>,
  doc: Record<string, unknown> | undefined,
  id: number | string,
) {
  const titleField = collection.admin?.useAsTitle
  const label =
    names[collection.slug] ||
    (typeof collection.labels?.singular === 'string' ? collection.labels.singular : collection.slug)
  const title =
    !byNumberOnly.has(collection.slug) && titleField && typeof doc?.[titleField] === 'string'
      ? ` “${doc[titleField]}”`
      : ''
  return `${label.toLowerCase()} #${id}${title}`
}

// Adds an entry whenever a person (or AI connection) deletes a record, ticks or clears "A person
// has checked factual claims", or verifies or rejects an Approved Fact. (Approvals and locks are
// recorded where they are set, in /api/protection.) Changes by the server itself (scripts,
// retention) are not recorded.
export function auditRecords(collection: CollectionConfig): CollectionConfig {
  if (unaudited.has(collection.slug)) return collection
  const named = (doc: Record<string, unknown> | undefined, id: number | string) =>
    recordName(collection, doc, id)
  return {
    ...collection,
    hooks: {
      ...collection.hooks,
      afterChange: [
        ...(collection.hooks?.afterChange || []),
        async ({ doc, previousDoc, operation, req }) => {
          if (!req.user || operation !== 'update' || !previousDoc) return doc
          const target = { collection: collection.slug, id: doc.id }
          if (
            'claimsReviewed' in doc &&
            Boolean(doc.claimsReviewed) !== Boolean(previousDoc.claimsReviewed)
          )
            await audit(
              req.payload,
              {
                action: doc.claimsReviewed ? 'approved' : 'unlocked',
                summary: `${doc.claimsReviewed ? 'Ticked' : 'Cleared'} “A person has checked factual claims” on ${named(doc, doc.id)}`,
                target,
              },
              req,
            )
          if (
            'lastReviewed' in doc &&
            (doc.lastReviewed ?? null) !== (previousDoc.lastReviewed ?? null)
          )
            await audit(
              req.payload,
              {
                action: doc.lastReviewed ? 'approved' : 'unlocked',
                summary: doc.lastReviewed
                  ? `Marked ${named(doc, doc.id)} as reviewed on ${String(doc.lastReviewed).slice(0, 10)}`
                  : `Cleared the review of ${named(doc, doc.id)}`,
                target,
              },
              req,
            )
          if (collection.slug === 'approved-facts' && doc.verification !== previousDoc.verification)
            await audit(
              req.payload,
              {
                action: doc.verification === 'verified' ? 'approved' : 'unlocked',
                summary: `Marked ${named(doc, doc.id)} as ${doc.verification} (was ${previousDoc.verification})`,
                target,
              },
              req,
            )
          return doc
        },
      ],
      afterDelete: [
        ...(collection.hooks?.afterDelete || []),
        async ({ doc, id, req }) => {
          if (!req.user) return
          await audit(
            req.payload,
            {
              action: 'deleted',
              summary: `Deleted ${named(doc, id)}`,
              target: { collection: collection.slug, id },
            },
            req,
          )
        },
      ],
    },
  }
}
