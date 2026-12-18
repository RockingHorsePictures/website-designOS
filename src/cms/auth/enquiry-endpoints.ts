import type { Endpoint, PayloadRequest, Where } from 'payload'
import { audit } from '../../lib/audit'
import { enquiriesCSV, statusLabels, type EnquiryRow } from '../../lib/enquiry-csv'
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

// GET /api/form-submissions/export.csv?status=new&form=3 downloads enquiries for a spreadsheet.
// Personal data leaves the site, so each download is recorded in the audit log.
const exportLimit = 10_000
export const enquiryExport: Endpoint = {
  path: '/export.csv',
  method: 'get',
  handler: async (req) => {
    if (!staff(req)) return json({ error: 'Not allowed.' }, 403)
    const url = new URL(req.url || '', 'http://localhost')
    const status = url.searchParams.get('status')
    const form = Number(url.searchParams.get('form'))
    const where: Where = {}
    if (status && status in statusLabels) where.status = { equals: status }
    if (Number.isInteger(form) && form > 0) where.form = { equals: form }
    const found = await req.payload.find({
      collection: 'form-submissions',
      where,
      sort: '-createdAt',
      limit: exportLimit,
      depth: 1,
      select: {
        createdAt: true,
        status: true,
        form: true,
        name: true,
        email: true,
        page: true,
        channel: true,
        notes: true,
        data: true,
        questions: true,
      },
      populate: { forms: { title: true } },
      user: req.user,
      overrideAccess: false,
    })
    await audit(req.payload, {
      action: 'exported',
      summary: `Downloaded ${found.docs.length} ${found.docs.length === 1 ? 'enquiry' : 'enquiries'} as a spreadsheet${status && status in statusLabels ? ` (${statusLabels[status].toLowerCase()})` : ''}`,
      actor: req.user!,
      headers: req.headers,
      target: { collection: 'form-submissions' },
    })
    const day = new Date().toISOString().slice(0, 10)
    return new Response(enquiriesCSV(found.docs as EnquiryRow[]), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="enquiries-${day}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  },
}
