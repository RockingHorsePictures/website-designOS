import { APIError } from 'payload'
import { cms, currentUser } from '@/lib/cms'
import {
  addPreviewComment,
  deletePreviewComment,
  listPreviewComments,
  resolvePreviewComment,
} from '@/lib/preview-comments'

// Comments on the Preview (src/lib/preview-comments.ts), for signed-in people only.
const headers = { 'Cache-Control': 'private, no-store' }
const failed = (error: unknown) =>
  error instanceof APIError
    ? Response.json({ error: error.message }, { status: error.status, headers })
    : (() => {
        throw error
      })()

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams
    const status = params.get('status')
    return Response.json(
      await listPreviewComments(await cms(), await currentUser(), {
        path: params.get('path'),
        status: status === 'open' || status === 'resolved' ? status : 'all',
        before: Number(params.get('before')) || undefined,
      }),
      { headers },
    )
  } catch (error) {
    return failed(error)
  }
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403, headers })
  const input = (await request.json().catch(() => ({}))) as Record<string, unknown>
  try {
    const payload = await cms()
    const user = await currentUser()
    if (input.action === 'add')
      return Response.json(await addPreviewComment(payload, user, input), { headers })
    if (input.action === 'resolve' || input.action === 'reopen')
      return Response.json(
        await resolvePreviewComment(payload, user, input.id, input.action === 'resolve'),
        { headers },
      )
    if (input.action === 'delete')
      return Response.json(await deletePreviewComment(payload, user, input.id), { headers })
    return Response.json({ error: 'Unknown action.' }, { status: 400, headers })
  } catch (error) {
    return failed(error)
  }
}
