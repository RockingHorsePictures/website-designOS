import { cms, currentUser } from '@/lib/cms'
import { codePreview } from '@/lib/code-preview'
import { releaseID } from '@/lib/releases'

// Release history for Overview: each saved version of the site, who saved it and when, and which
// is the Preview and which is Live. Snapshots themselves are never sent.
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return new Response('Sign in', { status: 401 })
  if (codePreview()) return Response.json({ codePreview: true })
  const payload = await cms()
  const page = Math.max(1, Number(new URL(request.url).searchParams.get('page')) || 1)
  const [state, found] = await Promise.all([
    payload.findGlobal({ slug: 'publication', depth: 0 }),
    payload.find({
      collection: 'site-releases',
      sort: '-createdAt',
      limit: 8,
      page,
      depth: 0,
      select: { label: true, createdBy: true, designosVersion: true, createdAt: true },
    }),
  ])
  const preview = releaseID(state.previewRelease)
  const live = releaseID(state.liveRelease)
  return Response.json(
    {
      releases: found.docs.map((doc) => ({
        id: doc.id,
        at: doc.createdAt,
        by: doc.createdBy,
        designosVersion: doc.designosVersion ?? null,
        preview: doc.id === preview,
        live: doc.id === live,
      })),
      preview,
      live,
      page: found.page,
      hasNextPage: found.hasNextPage,
      canPublish: ['admin', 'editor'].includes(user.role),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
