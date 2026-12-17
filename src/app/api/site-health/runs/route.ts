import { cms, currentUser } from '@/lib/cms'
import { latestRun, runSiteHealth } from '@/lib/health-runs'
import { canPublish } from '@/lib/roles'

// Run the scheduled Site health check now and record it (editors and administrators).
// At most once a minute, since it crawls Live.
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const user = await currentUser()
  if (!user || !canPublish(user))
    return Response.json(
      { error: 'Only editors and administrators can run the check.' },
      { status: 403 },
    )
  const payload = await cms()
  const last = await latestRun(payload)
  if (last && Date.now() - Date.parse(last.at) < 60_000)
    return Response.json(
      { error: 'The site was checked less than a minute ago. Try again shortly.' },
      { status: 429 },
    )
  const run = await runSiteHealth(payload, { trigger: 'manual' })
  return Response.json({ run }, { headers: { 'Cache-Control': 'private, no-store' } })
}
