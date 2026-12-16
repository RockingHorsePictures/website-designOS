import { cms, currentUser } from '@/lib/cms'
import { notificationsFor } from '@/lib/notifications'

// The bell in the admin header (src/editor/Notifications.tsx): GET lists this person's
// notifications; POST marks them all as seen.
export async function GET() {
  const user = await currentUser()
  if (!user) return Response.json({ error: 'Sign in.' }, { status: 401 })
  return Response.json(await notificationsFor(await cms(), user), {
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const user = await currentUser()
  if (!user || user.role === 'ai') return Response.json({ error: 'Sign in.' }, { status: 401 })
  // The field is closed to the API; only this route sets it, for the signed-in person only.
  await (
    await cms()
  ).db.updateOne({
    collection: 'users',
    id: user.id,
    data: { notificationsSeenAt: new Date().toISOString() },
    returning: false,
  })
  return Response.json({ ok: true })
}
