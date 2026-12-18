import { draftMode } from 'next/headers'
import { cms, currentUser } from '@/lib/cms'
import { contentCollections, contentPath, type ContentCollection } from '@/lib/urls'
import { defaultLocale, isLocale, localePath } from '@/lib/locales'

// Opens the saved draft of a page or record in the workspace preview, in the language asked for.
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return new Response('Sign in to preview drafts.', { status: 401 })
  const params = new URL(request.url).searchParams
  const collection = params.get('collection') as ContentCollection
  const id = Number(params.get('id'))
  const asked = params.get('locale')
  const locale = isLocale(asked) ? asked : defaultLocale
  if (!contentCollections.includes(collection) || !Number.isSafeInteger(id) || id <= 0)
    return new Response('Invalid preview.', { status: 400 })
  const doc = await (await cms())
    .findByID({ collection, id, draft: true, locale, overrideAccess: false, user })
    .catch(() => null)
  if (!doc) return new Response('Page not found.', { status: 404 })
  ;(await draftMode()).enable()
  return new Response(null, {
    status: 307,
    headers: {
      Location: `/workspace-preview${localePath(contentPath(collection, doc.slug), locale)}`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
