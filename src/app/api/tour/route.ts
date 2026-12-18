import { cms, currentUser } from '@/lib/cms'

// The first sign-in tour (src/editor/Help.tsx): POST records that this person finished or skipped
// it, so it doesn't start again. Help replays it without changing anything.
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
    data: { tourCompletedAt: new Date().toISOString() },
    returning: false,
  })
  return Response.json({ ok: true })
}
