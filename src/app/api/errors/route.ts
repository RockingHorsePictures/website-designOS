import { cms, currentUser } from '@/lib/cms'
import { errorGroups, markErrorFixed } from '@/lib/error-log'
import { canPublish } from '@/lib/roles'

// Server errors for Overview (src/lib/error-log.ts): editors and administrators.
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET() {
  const user = await currentUser()
  if (!user || !canPublish(user))
    return Response.json(
      { error: 'Only editors and administrators can see server errors.' },
      { status: 403 },
    )
  return Response.json(await errorGroups(await cms()), { headers })
}

// Mark a group fixed: it leaves the open list, and comes back (with a notification) if it recurs.
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const user = await currentUser()
  if (!user || !canPublish(user))
    return Response.json(
      { error: 'Only editors and administrators can mark errors fixed.' },
      { status: 403 },
    )
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null
  const id = Number(body?.id)
  if (!Number.isSafeInteger(id) || id <= 0)
    return Response.json({ error: 'Invalid error.' }, { status: 400 })
  const payload = await cms()
  if (!(await markErrorFixed(payload, id)))
    return Response.json({ error: 'Not found.' }, { status: 404 })
  return Response.json(await errorGroups(payload), { headers })
}
