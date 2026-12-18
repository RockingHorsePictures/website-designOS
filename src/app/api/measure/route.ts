import type { Payload } from 'payload'
import { cms, currentUser } from '@/lib/cms'
import { readBeacon } from '@/lib/measure'
import { measureSummary, recordMeasurements } from '@/lib/measure-store'
import { senderKey, withinLimit } from '@/lib/rate-limit'

// First-party measurement (src/lib/measure.ts). POST: the page's beacon from Live (same origin,
// no cookies needed); stored only as daily counts. GET: the summary for Overview, signed in.
let enabled: { at: number; on: boolean } | null = null
async function measuring(payload: Payload) {
  if (enabled && Date.now() - enabled.at < 60_000) return enabled.on
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
  enabled = { at: Date.now(), on: settings.analytics?.measure !== false }
  return enabled.on
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) return new Response(null, { status: 403 })
  const text = await request.text()
  if (text.length > 8192) return new Response(null, { status: 413 })
  let body: unknown = null
  try {
    body = JSON.parse(text)
  } catch {
    return new Response(null, { status: 400 })
  }
  const payload = await cms()
  if (!(await measuring(payload))) return new Response(null, { status: 204 })
  if (!(await withinLimit(payload, 'measure', senderKey(request.headers), 120, 60)))
    return new Response(null, { status: 429 })
  await recordMeasurements(payload, readBeacon(body))
  return new Response(null, { status: 204 })
}

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user || user.role === 'ai')
    return Response.json({ error: 'Sign in to see measurements.' }, { status: 401 })
  const payload = await cms()
  const days = Number(new URL(request.url).searchParams.get('days')) || 28
  return Response.json(
    {
      ...(await measureSummary(payload, Math.min(Math.max(days, 1), 365))),
      on: await measuring(payload),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
