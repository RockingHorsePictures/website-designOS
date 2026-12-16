import { cms, currentUser } from '@/lib/cms'
import { codePreview } from '@/lib/code-preview'
import { canEdit } from '@/lib/roles'
import { defaultLocale } from '@/lib/locales'
import { recordForPath } from '@/lib/site-state'

// For the bar signed-in people see on the public site: where to edit the page at this address.
// Anyone else gets 401 and learns nothing about the site's records.
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return new Response('Sign in', { status: 401 })
  if (codePreview()) return Response.json({ codePreview: true })
  const path = new URL(request.url).searchParams.get('path') || '/'
  if (!path.startsWith('/') || path.length > 500)
    return new Response('Unknown address', { status: 400 })
  const found = await recordForPath(await cms(), path)
  const locale = found && found.locale !== defaultLocale ? `?locale=${found.locale}` : ''
  return Response.json(
    {
      edit: found ? `/admin/collections/${found.collection}/${found.id}${locale}` : null,
      // Reviewers don't compose (src/lib/roles.ts).
      composer:
        found?.collection === 'pages' && canEdit(user)
          ? `/editor/${found.id}${found.locale !== defaultLocale ? `?locale=${found.locale}` : ''}`
          : null,
      title: found?.title ?? null,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
