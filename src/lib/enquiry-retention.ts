import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { audit } from './audit'

// Enquiries are personal data. They are kept for 12 months by default (the owner's decision of
// 2026-12-15); an administrator can choose another period, or keep them until deleted, in
// Site Settings → Enquiries. Older ones are removed when a new enquiry arrives and when staff open
// Overview (at most hourly), and staff can delete everything from one person on request.

export const retentionOptions = [
  { label: '3 months', value: '3' },
  { label: '6 months', value: '6' },
  { label: '12 months (recommended)', value: '12' },
  { label: '24 months', value: '24' },
  { label: '36 months', value: '36' },
  { label: 'Until someone deletes them', value: 'keep' },
]
export const defaultRetention = '12'

const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle
const pruneEvery = 60 * 60 * 1000
let lastPrune = 0

// The cut-off for a period: anything received before it is removed. None when kept.
export function retentionCutoff(months: string | null | undefined, now = new Date()) {
  const value = months || defaultRetention
  if (value === 'keep' || !/^\d+$/.test(value)) return null
  const cutoff = new Date(now)
  cutoff.setUTCMonth(cutoff.getUTCMonth() - Number(value))
  return cutoff
}

type Settings = { enquiryRetention?: string | null; enquiryRetentionFrom?: string | null }
const retentionSettings = async (payload: Payload) =>
  (await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true })) as Settings

// Removes enquiries older than the site's period. Returns how many were removed. On sites that
// existed before retention, nothing is removed until the notice period ends.
export async function pruneEnquiries(payload: Payload, now = new Date()) {
  const settings = await retentionSettings(payload)
  if (settings.enquiryRetentionFrom && new Date(settings.enquiryRetentionFrom) > now) return 0
  const cutoff = retentionCutoff(settings.enquiryRetention, now)
  if (!cutoff) return 0
  const { rows } = await db(payload).execute(
    sql`DELETE FROM form_submissions WHERE created_at < ${cutoff.toISOString()} RETURNING id`,
  )
  if (rows.length)
    await audit(payload, {
      action: 'deleted',
      summary: `Removed ${rows.length} ${rows.length === 1 ? 'enquiry' : 'enquiries'} older than ${settings.enquiryRetention || defaultRetention} months (the site's retention period)`,
      target: { collection: 'form-submissions' },
    })
  return rows.length
}

// During the notice period (sites that existed before retention): how many enquiries will be
// removed, and when. For administrators' Overview.
export async function retentionNotice(payload: Payload, now = new Date()) {
  const settings = await retentionSettings(payload)
  const from = settings.enquiryRetentionFrom ? new Date(settings.enquiryRetentionFrom) : null
  if (!from || from <= now) return null
  const cutoff = retentionCutoff(settings.enquiryRetention, from)
  if (!cutoff) return null
  const { rows } = await db(payload).execute(
    sql`SELECT count(*)::int AS n FROM form_submissions WHERE created_at < ${cutoff.toISOString()}`,
  )
  const count = (rows[0] as { n: number }).n
  return count
    ? { count, on: from.toISOString(), months: settings.enquiryRetention || defaultRetention }
    : null
}

// At most hourly per server, and never failing the request that triggered it.
export async function pruneEnquiriesSometimes(payload: Payload) {
  if (Date.now() - lastPrune < pruneEvery) return
  lastPrune = Date.now()
  await pruneEnquiries(payload).catch((error) =>
    payload.logger.error({ err: error, msg: 'Old enquiries could not be removed.' }),
  )
}

// Enquiries from one person: the address they gave, in the email field or as a whole answer
// (a JSON string equal to it, so bob@example.com never matches jimbob@example.com).
function fromPerson(email: string) {
  const address = email.trim().toLowerCase()
  return sql`(lower(email) = ${address} OR position(${JSON.stringify(address)} in lower(data::text)) > 0)`
}

export async function countEnquiriesFrom(payload: Payload, email: string) {
  const { rows } = await db(payload).execute(
    sql`SELECT count(*)::int AS n FROM form_submissions WHERE ${fromPerson(email)}`,
  )
  return (rows[0] as { n: number }).n
}

// Deletes every enquiry from one person (a request to erase their data). The audit log records
// how many, never the address.
export async function deleteEnquiriesFrom(
  payload: Payload,
  email: string,
  by: { id?: number | string; email?: string | null; role?: string | null },
  headers?: Headers,
) {
  const { rows } = await db(payload).execute(
    sql`DELETE FROM form_submissions WHERE ${fromPerson(email)} RETURNING id`,
  )
  await audit(payload, {
    action: 'deleted',
    summary: `Deleted ${rows.length} ${rows.length === 1 ? 'enquiry' : 'enquiries'} at a person's request (all from one address)`,
    actor: by,
    headers,
    target: { collection: 'form-submissions' },
  })
  return rows.length
}
