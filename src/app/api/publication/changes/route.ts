import { cms, currentUser } from '@/lib/cms'
import { codePreview } from '@/lib/code-preview'
import { siteState } from '@/lib/site-state'
import type { RecordChange } from '@/lib/site-changes'
import { defaultLocale } from '@/lib/locales'

// The admin status bar: edits not in Preview, and Preview changes not on Live (src/lib/site-state.ts).
export async function GET() {
  const user = await currentUser()
  if (!user) return new Response('Sign in', { status: 401 })
  if (codePreview()) return Response.json({ codePreview: true })
  const state = await siteState(await cms())
  const link = (change: RecordChange) => ({
    ...change,
    href:
      change.kind === 'removed'
        ? null
        : change.area === 'global'
          ? `/admin/globals/${change.slug}`
          : `/admin/collections/${change.slug}/${change.id}`,
  })
  return Response.json(
    {
      ...state,
      edits: state.edits.map(link),
      unreleased: state.unreleased.map(link),
      canPublish: ['admin', 'editor'].includes(user.role),
      defaultLocale,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
