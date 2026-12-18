import { searchSite } from '@/lib/admin-search'
import { cms, currentUser } from '@/lib/cms'
import { isLocale } from '@/lib/locales'

// Content search for the command palette (src/editor/CommandPalette.tsx). People only: AI tools
// read content through the bridge.
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user || user.role === 'ai') return Response.json({ error: 'Sign in.' }, { status: 401 })
  const params = new URL(request.url).searchParams
  const query = (params.get('q') || '').slice(0, 100)
  const asked = params.get('locale') || ''
  const locale = isLocale(asked) ? asked : undefined
  return Response.json(
    { results: await searchSite(await cms(), user, query, locale) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
