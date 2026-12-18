import type { Payload, TypedUser } from 'payload'
import { listAIChanges } from './ai-live/changes'
import { canUnlock } from './lock-rights'
import { canPublish } from './roles'
import { describeAlerts } from './health-alerts'
import { runsWithNewAlerts } from './health-runs'
import { errorsSince } from './error-log'

// In-app notifications (the bell in the admin header; owner decision 2026-12-16). Nothing extra is
// stored: they are read from what the site already records (enquiries, the audit log and the AI
// change log), filtered to what each role may see, leaving out the person's own actions. Each
// person stores only when they last looked (users.notificationsSeenAt). In-app only: no emails.
//   New enquiries (not spam): editors and administrators.
//   Unlock requests: whoever can unlock.
//   AI changes to review: editors and administrators.
//   New Site health alerts from a check (src/lib/health-runs.ts): editors and administrators.
//   New server errors, or fixed ones that came back (src/lib/error-log.ts): editors and
//   administrators.
//   Publishing and sign-offs: everyone.
export type Notification = {
  id: string
  kind:
    | 'enquiry'
    | 'unlock-request'
    | 'ai-change'
    | 'publishing'
    | 'sign-off'
    | 'site-health'
    | 'server-error'
  at: string
  title: string
  href: string
}
export const notificationDays = 30
const perSource = 20
const listed = 30

const publishing = ['preview', 'publish', 'unpublish'] as const
const signOffs = ['approved', 'locked', 'unlocked'] as const

function targetHref(collection?: string | null, id?: string | null) {
  if (collection?.startsWith('global:')) return `/admin/globals/${collection.slice(7)}`
  if (collection && id) return `/admin/collections/${collection}/${id}`
  return '/admin'
}

export async function notificationsFor(
  payload: Payload,
  user: TypedUser,
  now = new Date(),
): Promise<{ items: Notification[]; unread: number }> {
  if (!user || user.role === 'ai') return { items: [], unread: 0 }
  const since = new Date(now.getTime() - notificationDays * 24 * 3600 * 1000).toISOString()
  const editor = canPublish(user)
  const unlocker = await canUnlock(payload, user)
  const actions = [...publishing, ...signOffs, ...(unlocker ? (['unlock-requested'] as const) : [])]
  const [audit, enquiries, ai, health, errors] = await Promise.all([
    payload.find({
      collection: 'audit-log',
      where: {
        and: [
          { action: { in: actions } },
          { createdAt: { greater_than: since } },
          { actorEmail: { not_equals: user.email } },
        ],
      },
      sort: '-createdAt',
      limit: perSource * 2,
      depth: 0,
      overrideAccess: true,
    }),
    editor
      ? payload.find({
          collection: 'form-submissions',
          where: {
            and: [{ status: { not_equals: 'spam' } }, { createdAt: { greater_than: since } }],
          },
          select: { name: true, email: true, form: true, createdAt: true },
          populate: { forms: { title: true } },
          sort: '-createdAt',
          limit: perSource,
          depth: 1,
          overrideAccess: true,
        })
      : null,
    editor ? listAIChanges(payload, since, perSource) : [],
    editor ? runsWithNewAlerts(payload, since, perSource) : [],
    editor ? errorsSince(payload, since, perSource).catch(() => []) : [],
  ])
  const items: Notification[] = [
    ...audit.docs.map((entry): Notification => {
      const kind = (publishing as readonly string[]).includes(entry.action)
        ? 'publishing'
        : entry.action === 'unlock-requested'
          ? 'unlock-request'
          : 'sign-off'
      const who = entry.actorEmail || 'Someone'
      return {
        id: `audit-${entry.id}`,
        kind,
        at: entry.createdAt,
        title: `${who}: ${entry.summary}`,
        href:
          kind === 'publishing'
            ? '/admin'
            : kind === 'unlock-request'
              ? '/admin/locked'
              : targetHref(entry.targetCollection, entry.targetId),
      }
    }),
    ...(enquiries?.docs || []).map((doc): Notification => {
      const form = doc.form && typeof doc.form === 'object' ? doc.form.title : null
      return {
        id: `enquiry-${doc.id}`,
        kind: 'enquiry',
        at: doc.createdAt,
        title: `New enquiry from ${doc.name || doc.email || 'a visitor'}${form ? ` (${form})` : ''}`,
        href: `/admin/collections/form-submissions/${doc.id}`,
      }
    }),
    ...ai
      .filter((change) => !change.undone_at)
      .map(
        (change): Notification => ({
          id: `ai-${change.id}`,
          kind: 'ai-change',
          at: new Date(change.at).toISOString(),
          title: `AI ${change.action === 'create' ? 'added' : 'changed'} ${change.title || change.collection || change.global || 'a record'}: review it`,
          href: change.global
            ? `/admin/globals/${change.global}`
            : targetHref(change.collection, change.doc_id),
        }),
      ),
    ...health.map(
      (run): Notification => ({
        id: `health-${run.id}`,
        kind: 'site-health',
        at: run.at,
        title: `Site health found ${describeAlerts(run.alerts.filter((a) => a.new))}`,
        href: '/admin#site-health-title',
      }),
    ),
    ...errors.map((group): Notification => {
      const back = group.reopenedAt && group.reopenedAt > group.firstSeen
      return {
        id: `error-${group.id}-${back ? group.reopenedAt : 'new'}`,
        kind: 'server-error',
        at: back ? group.reopenedAt! : group.firstSeen,
        title: `${back ? 'A fixed server error came back' : 'New server error'}: ${group.message.slice(0, 80)}`,
        href: '/admin#server-errors-title',
      }
    }),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, listed)
  const seen = (user as { notificationsSeenAt?: string | null }).notificationsSeenAt
  const unread = items.filter((item) => !seen || item.at > seen).length
  return { items, unread }
}
