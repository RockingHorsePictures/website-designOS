import { cms, currentUser } from '@/lib/cms'
import { healthHistory } from '@/lib/health-runs'
import { canEdit, canPublish } from '@/lib/roles'

// Site health history for Overview (src/editor/SiteHealth.tsx): recent runs for the trend, and
// the latest run's alerts. `scheduler` says whether something runs the daily check.
export async function GET() {
  const user = await currentUser()
  if (!user || user.role === 'ai')
    return Response.json({ error: 'Sign in to see site health.' }, { status: 401 })
  const payload = await cms()
  return Response.json(
    {
      ...(await healthHistory(payload)),
      scheduler: Boolean(process.env.CRON_SECRET) || process.env.SITE_ENV === 'local',
      canRun: canPublish(user),
      canRedirect: canEdit(user),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
