import type { Payload, TypedUser } from 'payload'
import { remindIfExpiring } from './connect'
import { cms } from '../cms'
import { issuesOf, withIssues } from './errors'

// Shared by the /api/ai/* routes. The live AI connection authenticates with its key
// (`Authorization: users API-Key <key>`); people use their normal admin session.

export const json = (body: unknown, status = 200) => Response.json(body, { status })
export const failure = (error: unknown) => {
  const status =
    error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
      ? error.status
      : 500
  if (status >= 500) return json({ error: 'The request failed on the server.' }, status)
  const message = error instanceof Error ? error.message : 'The request was not accepted.'
  const issues = issuesOf(error)
  return json({ error: withIssues(message, issues), ...(issues.length ? { issues } : {}) }, status)
}

export async function aiCaller(
  request: Request,
): Promise<{ payload: Payload; user: TypedUser } | Response> {
  const payload = await cms()
  const { user } = await payload.auth({ headers: request.headers })
  const live = user as (TypedUser & { aiConnection?: string | null }) | null
  if (!live || live.role !== 'ai' || live.aiConnection !== 'live')
    return json(
      {
        error:
          'This AI connection is not valid any more: its key may have expired (an administrator can renew it from Overview → AI editing), or it was disconnected. To connect again: npm run ai:connect -- live <site address>',
      },
      401,
    )
  // From 14 days before the key expires, administrators are reminded once.
  await remindIfExpiring(payload, new URL(request.url).origin).catch((error) =>
    payload.logger.warn({ err: error, msg: 'AI key renewal reminder not sent.' }),
  )
  return { payload, user: { ...live, collection: 'users' } as TypedUser }
}

export const sameOrigin = (request: Request) =>
  request.headers.get('origin') === new URL(request.url).origin
