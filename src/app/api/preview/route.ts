import { draftMode } from 'next/headers'
import { cms, currentUser } from '@/lib/cms'
import { contentCollections, type ContentCollection } from '@/lib/urls'
import { defaultLocale, isLocale, localePath } from '@/lib/locales'
import { docPath } from '@/lib/page-paths'

// Opens the saved draft of a page or record in the workspace preview, in the language asked for;
// or, with ?path=/about (screenshots of drafts, scripts/screenshot.ts), the workspace preview of
// that address.
const sitePath = /^\/(?:[A-Za-z0-9._~%-]+(?:\/[A-Za-z0-9._~%-]+)*\/?)?$/
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return new Response('Sign in to preview drafts.', { status: 401 })
  const params = new URL(request.url).searchParams
  const path = params.get('path')
  if (path !== null) {
    // Dot segments, plain or encoded, would leave the workspace preview.
    if (!sitePath.test(path) || /%2e/i.test(path) || path.split('/').some((p) => /^\.+$/.test(p)))
      return new Response('Invalid preview.', { status: 400 })
    ;(await draftMode()).enable()
    return new Response(null, {
      status: 307,
      headers: {
        Location: `/workspace-preview${path === '/' ? '' : path}`,
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    })
  }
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
      Location: `/workspace-preview${localePath(docPath(collection, doc), locale)}`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
