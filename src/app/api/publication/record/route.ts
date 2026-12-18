import { cms, currentUser } from '@/lib/cms'
import { codePreview } from '@/lib/code-preview'
import { defaultLocale, isLocale } from '@/lib/locales'
import { recordState } from '@/lib/site-state'
import { contentCollections, type ContentCollection } from '@/lib/urls'

// One record's place on the path, for its edit screen and the composer: its address in Preview
// and on Live, and whether it changed since (src/lib/site-state.ts).
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return new Response('Sign in', { status: 401 })
  const url = new URL(request.url)
  const collection = url.searchParams.get('collection') as ContentCollection
  const id = url.searchParams.get('id') || ''
  const locale = url.searchParams.get('locale') || defaultLocale
  if (!contentCollections.includes(collection) || !/^\d+$/.test(id) || !isLocale(locale))
    return new Response('Unknown record', { status: 400 })
  if (codePreview()) return Response.json({ codePreview: true })
  return Response.json(await recordState(await cms(), collection, id, locale), {
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
