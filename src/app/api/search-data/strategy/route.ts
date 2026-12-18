import { cms, currentUser } from '@/lib/cms'
import { addGapToStrategy, gapFields } from '@/lib/search-run'
import { canEdit } from '@/lib/roles'

// "Add to Search Strategy" for a search gap on Overview (people who can edit, not AI).
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const user = await currentUser()
  if (!user || user.role === 'ai' || !canEdit(user))
    return Response.json({ error: 'You can’t change the Search Strategy.' }, { status: 403 })
  const body = (await request.json().catch(() => null)) as { kind?: unknown; text?: unknown } | null
  const kind = body?.kind
  const text = typeof body?.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : ''
  if ((kind !== 'question' && kind !== 'topic') || !text || text.length > 200)
    return Response.json({ error: 'Choose a search to add.' }, { status: 400 })
  const result = await addGapToStrategy(await cms(), user, kind as keyof typeof gapFields, text)
  return Response.json({ result }, { headers: { 'Cache-Control': 'private, no-store' } })
}
