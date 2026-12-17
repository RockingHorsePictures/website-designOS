import { cms, currentUser } from '@/lib/cms'
import { latestRun } from '@/lib/health-runs'
import { searchConfig } from '@/lib/search-console'
import { canEdit } from '@/lib/roles'
import { siteOrigin } from '@/lib/urls'

// Search data for Overview (src/editor/SearchPerformance.tsx): what the latest daily run fetched
// from Search Console and Bing, and which connections are set up. Never the keys themselves.
export async function GET() {
  const user = await currentUser()
  if (!user || user.role === 'ai')
    return Response.json({ error: 'Sign in to see search data.' }, { status: 401 })
  const payload = await cms()
  const config = searchConfig(process.env, siteOrigin())
  const latest = await latestRun(payload)
  return Response.json(
    {
      google: config.google
        ? { serviceAccount: config.google.clientEmail, property: config.google.property }
        : null,
      bing: config.bing ? { site: config.bing.site } : null,
      problems: config.problems,
      at: latest?.at ?? null,
      search: latest?.search ?? null,
      canAdd: canEdit(user),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
