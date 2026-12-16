import { APIError } from 'payload'
import { cms, currentUser } from '@/lib/cms'
import { applyReplace, findMatches, type FindOptions } from '@/lib/find-replace'
import { isLocale } from '@/lib/locales'
import { canEdit } from '@/lib/roles'

// Admin → Find and replace (src/editor/FindReplace.tsx). POST { action: 'preview' } lists what
// would change; POST { action: 'apply', records } changes the chosen records, each re-read first.
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const user = await currentUser()
  if (!user || user.role === 'ai') return Response.json({ error: 'Sign in.' }, { status: 401 })
  if (!canEdit(user))
    return Response.json({ error: 'Your role can’t change content.' }, { status: 403 })
  const body = (await request.json().catch(() => null)) as
    | (FindOptions & {
        action?: string
        locale?: string
        records?: { key: string; updatedAt: string }[]
      })
    | null
  if (!body) return Response.json({ error: 'Invalid request.' }, { status: 400 })
  const options: FindOptions = {
    find: String(body.find ?? ''),
    replace: String(body.replace ?? ''),
    matchCase: Boolean(body.matchCase),
    wholeWord: Boolean(body.wholeWord),
  }
  const locale = isLocale(body.locale) ? body.locale : undefined
  const payload = await cms()
  try {
    if (body.action === 'preview')
      return Response.json({ records: await findMatches(payload, user, options, locale) })
    if (body.action === 'apply')
      return Response.json(await applyReplace(payload, user, options, body.records ?? [], locale))
    return Response.json({ error: 'Unknown action.' }, { status: 400 })
  } catch (error) {
    if (error instanceof APIError)
      return Response.json({ error: error.message }, { status: error.status })
    throw error
  }
}
