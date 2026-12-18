import type { Payload, PayloadRequest } from 'payload'
import { audit, type AuditEntry } from './audit'
import { siteOrigin } from './urls'

// Security alerts: changes every administrator should hear about, because one they did not
// expect may mean an account was taken over. Each is an audit-log entry marked as an alert
// (shown on administrators' Overview for 14 days) and, when email is set up, an email to every
// administrator. A failed email never stops the change.

export const alertDays = 14

export async function securityAlert(
  payload: Payload,
  entry: AuditEntry,
  email: { subject: string; lines: string[] },
  // With req, the entry joins the change's transaction (see audit()).
  { req, site = siteOrigin() }: { req?: PayloadRequest; site?: string } = {},
) {
  await audit(payload, { ...entry, alert: true }, req)
  if (!process.env.SMTP_HOST) {
    payload.logger.info(`Security alert: ${entry.summary}`)
    return
  }
  const admins = await payload.find({
    collection: 'users',
    where: { role: { equals: 'admin' } },
    depth: 0,
    limit: 100,
    overrideAccess: true,
    // Inside the change's transaction, so a new administrator is told too.
    ...(req ? { req } : {}),
  })
  const to = admins.docs.map((u) => u.email).filter(Boolean)
  if (!to.length) return
  await payload
    .sendEmail({
      to: to.join(','),
      subject: `${email.subject} (${new URL(site).host})`,
      text: [
        ...email.lines,
        '',
        `When: ${new Date().toUTCString()}`,
        `Every administrator of ${site} gets this email. The audit log has the details: ${site}/admin/collections/audit-log`,
      ].join('\n'),
    })
    .catch(() => payload.logger.warn(`Security alert email failed: ${entry.summary}`))
}

// The alerts of the last 14 days, newest first, for administrators' Overview.
export async function recentAlerts(payload: Payload, now = new Date()) {
  const since = new Date(now.getTime() - alertDays * 24 * 60 * 60 * 1000)
  const { docs } = await payload.find({
    collection: 'audit-log',
    where: {
      and: [{ alert: { equals: true } }, { createdAt: { greater_than: since.toISOString() } }],
    },
    sort: '-createdAt',
    limit: 5,
    depth: 0,
    overrideAccess: true,
  })
  return docs.map((d) => ({ id: d.id, summary: d.summary, at: d.createdAt }))
}
