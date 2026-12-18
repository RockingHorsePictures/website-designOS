import { cms, currentUser } from '@/lib/cms'
import { listActivity } from '@/lib/activity'

// Admin → Activity (src/editor/Activity.tsx): people's changes with before and after, newest first,
// for editors and administrators. Read-only: entries are written by the save hooks.
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user || user.role === 'ai') return Response.json({ error: 'Sign in.' }, { status: 401 })
  const params = new URL(request.url).searchParams
  const text = (key: string) => params.get(key)?.slice(0, 200) || undefined
  const before = Number(params.get('before'))
  const result = await listActivity(await cms(), user, {
    collection: text('collection'),
    id: text('id'),
    global: text('global'),
    actor: text('actor'),
    before: Number.isSafeInteger(before) && before > 0 ? before : undefined,
  })
  if (!result)
    return Response.json(
      { error: 'Only editors and administrators can see the activity log.' },
      { status: 403 },
    )
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
}
