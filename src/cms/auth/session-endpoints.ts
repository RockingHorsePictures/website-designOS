import type { Endpoint, PayloadRequest } from 'payload'
import { generateExpiredPayloadCookie } from 'payload/shared'
import { audit } from '../../lib/audit'
import { endSessions, listSessions } from '../../lib/auth/sessions'
import { clearMarkerCookie } from '../../lib/auth/two-factor'

// Signed-in sessions over the REST API (/api/users/<id>/sessions…), used by the account screen.
// People see and end their own sessions; administrators also those of anyone else (an account
// that may have been taken over). AI accounts have no sessions here.

const json = (body: unknown, status = 200, cookies: string[] = []) => {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return Response.json(body, { status, headers })
}
const sessions = (n: number) => `${n} ${n === 1 ? 'session' : 'sessions'}`
const body = async (req: PayloadRequest) =>
  ((req.json ? await req.json().catch(() => ({})) : {}) || {}) as Record<string, unknown>

async function whose(req: PayloadRequest) {
  const user = req.user
  if (!user || user.collection !== 'users' || user.role === 'ai') return null
  const id = String(req.routeParams?.id || '')
  const own = String(user.id) === id
  if (!own && user.role !== 'admin') return null
  const person = await req.payload
    .findByID({ collection: 'users', id, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!person || person.role === 'ai') return null
  return { person, own, currentSid: own ? ((user as { _sid?: string })._sid ?? null) : null }
}

// Signing yourself out of this browser too: the session cookie and the two-step marker go.
const signedOutHere = (req: PayloadRequest) => [
  generateExpiredPayloadCookie({
    collectionAuthConfig: req.payload.collections.users.config.auth,
    cookiePrefix: req.payload.config.cookiePrefix,
  }),
  clearMarkerCookie(),
]

const list: Endpoint = {
  path: '/:id/sessions',
  method: 'get',
  handler: async (req) => {
    const found = await whose(req)
    if (!found) return json({ error: 'Not allowed.' }, 403)
    return json({ sessions: await listSessions(req.payload, found.person.id, found.currentSid) })
  },
}

// POST { sid }: ends one session.
const endOne: Endpoint = {
  path: '/:id/sessions/end',
  method: 'post',
  handler: async (req) => {
    const found = await whose(req)
    if (!found) return json({ error: 'Not allowed.' }, 403)
    const { sid } = await body(req)
    if (typeof sid !== 'string' || !sid) return json({ error: 'Choose a session.' }, 400)
    const session = (await listSessions(req.payload, found.person.id)).find((s) => s.id === sid)
    if (!session || !(await endSessions(req.payload, found.person.id, { sid })))
      return json({ error: 'That session has already ended.' }, 404)
    await audit(req.payload, {
      action: 'session-ended',
      summary: found.own
        ? `Signed out one of their sessions (${session.device})`
        : `Signed out a session of ${found.person.email} (${session.device})`,
      target: { collection: 'users', id: found.person.id },
    })
    const here = sid === found.currentSid
    return json({ ok: true, signedOut: here }, 200, here ? signedOutHere(req) : [])
  },
}

// POST { keepCurrent }: ends every session (yours: optionally all but this one).
const endAll: Endpoint = {
  path: '/:id/sessions/end-all',
  method: 'post',
  handler: async (req) => {
    const found = await whose(req)
    if (!found) return json({ error: 'Not allowed.' }, 403)
    const keep = found.own && (await body(req)).keepCurrent === true ? found.currentSid : null
    const ended = await endSessions(req.payload, found.person.id, { except: keep })
    await audit(req.payload, {
      action: 'signed-out-everywhere',
      summary: found.own
        ? keep
          ? `Signed out everywhere except this device (${sessions(ended)})`
          : `Signed out everywhere (${sessions(ended)})`
        : `Signed ${found.person.email} out everywhere (${sessions(ended)})`,
      target: { collection: 'users', id: found.person.id },
    })
    const here = found.own && !keep
    return json({ ok: true, ended, signedOut: here }, 200, here ? signedOutHere(req) : [])
  },
}

export const sessionEndpoints = [list, endOne, endAll]
