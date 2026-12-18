import type { TypedUser } from 'payload'
import { cms, currentUser } from '@/lib/cms'
import { codePreview, codePreviewMessage } from '@/lib/code-preview'
import { releaseID } from '@/lib/releases'
import {
  aiStatus,
  decideConnection,
  disconnectAI,
  pendingConnection,
  renewAIKey,
  setAIEditing,
} from '@/lib/ai-live/connect'
import { withinLimit } from '@/lib/rate-limit'
import { audit } from '@/lib/audit'
import { listAIChanges, undoAIChange, undoAIChanges } from '@/lib/ai-live/changes'
import { failure, json, sameOrigin } from '@/lib/ai-live/http'

// Overview → AI editing. Status and the change list for staff; undo for staff; switching AI edits,
// approving a connection and disconnecting for administrators.
async function staff() {
  const user = await currentUser()
  return user && (user.role === 'admin' || user.role === 'editor') ? user : null
}
export async function GET(request: Request) {
  const user = await staff()
  if (!user) return json({ error: 'Sign in first.' }, 401)
  const payload = await cms()
  // Admin → Changes by AI: every change, a page at a time (?all=1&before=<id>).
  const params = new URL(request.url).searchParams
  if (params.get('all')) {
    const before = Number(params.get('before'))
    const batch = params.get('batch')
    const page = 50
    const changes = await listAIChanges(
      payload,
      null,
      page + 1,
      Number.isSafeInteger(before) && before > 0 ? before : undefined,
      batch && /^[A-Za-z0-9_-]{1,100}$/.test(batch) ? batch : undefined,
    )
    return json({
      changes: changes.slice(0, page),
      next: changes.length > page ? changes[page - 1].id : null,
    })
  }
  const publication = await payload.findGlobal({ slug: 'publication', depth: 0 })
  const previewID = releaseID(publication.previewRelease)
  const preview = previewID
    ? ((await payload
        .findByID({
          collection: 'site-releases',
          id: previewID,
          depth: 0,
          select: { createdAt: true },
        } as never)
        .catch(() => null)) as { createdAt?: string } | null)
    : null
  const since = preview?.createdAt || null
  return json({
    ...(await aiStatus(payload)),
    canManage: user.role === 'admin',
    since,
    changes: await listAIChanges(payload, since),
  })
}
export async function POST(request: Request) {
  if (codePreview()) return json({ error: codePreviewMessage() }, 403)
  if (!sameOrigin(request)) return json({ error: 'Invalid origin.' }, 403)
  const user = await staff()
  if (!user) return json({ error: 'Sign in first.' }, 401)
  const payload = await cms()
  const body = (await request.json().catch(() => ({}))) as {
    action?: string
    days?: number
    id?: number
    ids?: number[]
    confirmDelete?: boolean
    code?: string
    allow?: boolean
  }
  try {
    const person = { ...user, collection: 'users' } as TypedUser
    const confirmDelete = body.confirmDelete === true
    if (body.action === 'undo')
      return json(await undoAIChange(payload, person, Number(body.id), { confirmDelete }))
    if (body.action === 'undo-many')
      return json({
        results: await undoAIChanges(payload, person, body.ids || [], { confirmDelete }),
      })
    if (user.role !== 'admin')
      return json({ error: 'Only an administrator can change AI access.' }, 403)
    if (body.action === 'editing') {
      const days = Math.max(0, Math.min(30, Number(body.days) || 0))
      await setAIEditing(payload, days ? new Date(Date.now() + days * 86_400_000) : null)
      await audit(payload, {
        action: 'ai-editing',
        summary: days
          ? `Allowed AI edits for ${days} ${days === 1 ? 'day' : 'days'}`
          : 'Turned AI edits off (the AI connection can still read)',
        actor: user,
        headers: request.headers,
      })
      return json(await aiStatus(payload))
    }
    if (body.action === 'renew') {
      const until = await renewAIKey(payload)
      await audit(payload, {
        action: 'ai-renewed',
        summary: `Renewed the AI connection until ${until.toISOString().slice(0, 10)}`,
        actor: user,
        headers: request.headers,
      })
      return json(await aiStatus(payload))
    }
    if (body.action === 'disconnect') {
      const was = (await aiStatus(payload)).connected
      await disconnectAI(payload)
      if (was)
        await audit(payload, {
          action: 'ai-disconnected',
          summary: 'Disconnected the AI tool (its key stopped working)',
          actor: user,
          headers: request.headers,
        })
      return json(await aiStatus(payload))
    }
    // The administrator types the code their own AI tool shows; guesses are limited.
    if (body.action === 'review' || body.action === 'decide') {
      if (!(await withinLimit(payload, 'ai-connect-review', String(user.id), 20, 900)))
        return json({ error: 'Too many attempts. Wait a few minutes and try again.' }, 429)
      const pending = await pendingConnection(payload, String(body.code || ''))
      if (!pending)
        return json(
          {
            error:
              'No connection request has that code. Check it against your AI tool, or start the connection again there (codes last 15 minutes).',
          },
          404,
        )
      if (body.action === 'review') return json(pending)
      return json(
        await decideConnection(
          payload,
          pending.code,
          Boolean(body.allow),
          user,
          new URL(request.url).origin,
        ),
      )
    }
    return json({ error: 'Unknown action.' }, 400)
  } catch (error) {
    return failure(error)
  }
}
