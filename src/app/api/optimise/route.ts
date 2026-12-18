import { APIError, type TypedUser } from 'payload'
import { cms, currentUser } from '@/lib/cms'
import {
  canOptimise,
  optimiseOverview,
  resumeOptimise,
  startOptimise,
  stepOptimise,
  stopOptimise,
} from '@/lib/ai/optimise-run'

// Overview → Optimise (src/editor/Optimise.tsx), for administrators and editors. GET: what it
// would fix and the current run. POST { action: 'start', scope: 'batch' | 'all' }, then
// { action: 'step', id } once per fix; { action: 'resume' | 'stop', id }.
export const maxDuration = 120

async function person() {
  const user = await currentUser()
  return user && user.role !== 'ai' ? ({ ...user, collection: 'users' } as TypedUser) : null
}
export async function GET() {
  const user = await person()
  if (!user) return Response.json({ error: 'Sign in.' }, { status: 401 })
  if (!canOptimise(user))
    return Response.json({ error: 'Administrators and editors can use Optimise.' }, { status: 403 })
  return Response.json(await optimiseOverview(await cms(), user))
}

const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^optimise-[0-9]{8}-[0-9a-f]{8}$/.test(id)

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const user = await person()
  if (!user) return Response.json({ error: 'Sign in.' }, { status: 401 })
  if (!canOptimise(user))
    return Response.json({ error: 'Administrators and editors can use Optimise.' }, { status: 403 })
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return Response.json({ error: 'Invalid request.' }, { status: 400 })
  const payload = await cms()
  try {
    if (body.action === 'start')
      return Response.json({ run: await startOptimise(payload, user, body.scope) })
    if (!validId(body.id)) return Response.json({ error: 'Unknown run.' }, { status: 400 })
    if (body.action === 'step') return Response.json(await stepOptimise(payload, user, body.id))
    if (body.action === 'resume')
      return Response.json({ run: await resumeOptimise(payload, body.id) })
    if (body.action === 'stop') return Response.json({ run: await stopOptimise(payload, body.id) })
    return Response.json({ error: 'Unknown action.' }, { status: 400 })
  } catch (error) {
    if (error instanceof APIError)
      return Response.json({ error: error.message }, { status: error.status })
    payload.logger.error({ err: error }, 'Optimise failed')
    return Response.json({ error: 'Optimise didn’t work. Try again.' }, { status: 500 })
  }
}
