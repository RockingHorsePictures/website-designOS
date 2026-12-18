import type { Endpoint, PayloadRequest } from 'payload'
import { countEnquiriesFrom, deleteEnquiriesFrom } from '../../lib/enquiry-retention'

// Deleting a person's enquiries on request (/api/form-submissions/from-person), from the
// enquiries list. Staff only: never AI accounts, which cannot read enquiries at all.
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const staff = (req: PayloadRequest) => ['admin', 'editor'].includes(req.user?.role || '')
const validEmail = (value: unknown): value is string =>
  typeof value === 'string' && /^[^\s@]+@[^\s@]+$/.test(value.trim()) && value.length <= 320

// POST { email } counts; POST { email, confirm: true } deletes.
export const enquiryFromPerson: Endpoint = {
  path: '/from-person',
  method: 'post',
  handler: async (req) => {
    if (!staff(req)) return json({ error: 'Not allowed.' }, 403)
    const body = ((req.json ? await req.json().catch(() => ({})) : {}) || {}) as {
      email?: unknown
      confirm?: unknown
    }
    if (!validEmail(body.email)) return json({ error: 'Enter the email address they used.' }, 400)
    if (body.confirm !== true)
      return json({ count: await countEnquiriesFrom(req.payload, body.email) })
    const deleted = await deleteEnquiriesFrom(req.payload, body.email, req.user!, req.headers)
    return json({ deleted })
  },
}
