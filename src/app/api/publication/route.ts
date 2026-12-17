import { cms, currentUser } from '@/lib/cms'
import { canPublish } from '@/lib/roles'
import { changePublication, releaseID } from '@/lib/releases'
import { changeSchedule, scheduledAction } from '@/lib/scheduled-publish'
export async function GET() {
  const user = await currentUser()
  if (!user) return new Response('Sign in', { status: 401 })
  const state = await (await cms()).findGlobal({ slug: 'publication', depth: 0 })
  return Response.json(
    {
      preview: releaseID(state.previewRelease),
      live: releaseID(state.liveRelease),
      liveChangedAt: state.liveChangedAt,
      canPublish: canPublish(user),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return new Response('Invalid origin', { status: 403 })
  const user = await currentUser()
  if (!user) return new Response('Sign in', { status: 401 })
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return new Response('Invalid request', { status: 400 })
    const { action, expected, release = null, at } = body
    const valid = (id: unknown) => id === null || (Number.isSafeInteger(id) && (id as number) > 0)
    if (!valid(expected) || !valid(release)) return new Response('Invalid release', { status: 400 })
    // Only the scheduled job itself publishes "as scheduled" (src/lib/scheduled-publish.ts).
    if (action === scheduledAction) return new Response('Unknown action', { status: 400 })
    if (action === 'schedule' || action === 'cancel-schedule')
      await changeSchedule(await cms(), user, action, expected, at)
    else await changePublication(await cms(), user, action, expected, release)
    return Response.json({ ok: true })
  } catch (error) {
    // Expected publishing problems carry a status and a readable message; anything else (for
    // example a database error) is logged, not shown.
    const status =
      typeof error === 'object' && error && 'status' in error ? Number(error.status) : 500
    if (status >= 500) console.error(error)
    // Save to Preview names every record that needs fixing, with a link (src/lib/releases.ts).
    const problems =
      status < 500 && typeof error === 'object' && error && 'data' in error
        ? (error.data as { problems?: unknown } | undefined)?.problems
        : undefined
    return Response.json(
      {
        error:
          status < 500 && error instanceof Error
            ? error.message
            : 'Publication failed. Nothing was changed; try again.',
        ...(Array.isArray(problems) && { problems }),
      },
      { status: status < 500 ? status : 500 },
    )
  }
}
