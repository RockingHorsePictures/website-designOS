import type { Endpoint, PayloadRequest } from 'payload'
import { generateExpiredPayloadCookie } from 'payload/shared'
import {
  checkSecondFactor,
  clearMarkerCookie,
  endSession,
  enrolled,
  markerCookie,
  needsSecondFactor,
  replaceRecoveryCodes,
  resetSecondFactor,
  sessionVerified,
  setupDetails,
  signedInPerson,
} from '../../lib/auth/two-factor'
import { clientIP, withinLimit } from '../../lib/rate-limit'
import { recentlySignedIn } from './recent-sign-in'
import { audit } from '../../lib/audit'

// The second sign-in step over the REST API (/api/users/two-factor…). The /two-factor page uses
// the same endpoints, so scripts and the browser take exactly the same path.

const json = (body: unknown, status = 200, cookies: string[] = []) => {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return Response.json(body, { status, headers })
}
const body = async (req: PayloadRequest) =>
  ((req.json ? await req.json().catch(() => ({})) : {}) || {}) as Record<string, unknown>

// GET: where this session stands, and while setting up, the secret to scan.
const status: Endpoint = {
  path: '/two-factor',
  method: 'get',
  handler: async (req) => {
    const person = await signedInPerson(req.payload, req.headers)
    if (!person) return json({ signedIn: false })
    const required = needsSecondFactor(person)
    const verified = !required || sessionVerified(req.headers, person)
    const isEnrolled = required && (await enrolled(req.payload, person.id))
    const setup =
      required && !verified && !isEnrolled ? await setupDetails(req.payload, person.id) : null
    return json({ signedIn: true, required, verified, enrolled: isEnrolled, setup })
  },
}

// POST { code } or { recoveryCode }: completes the second step for this session.
const verify: Endpoint = {
  path: '/two-factor',
  method: 'post',
  handler: async (req) => {
    const person = await signedInPerson(req.payload, req.headers)
    if (!person?._sid) return json({ error: 'Sign in again.' }, 401)
    if (needsSecondFactor(person)) {
      const scale = process.env.SITE_ENV === 'local' ? 10 : 1
      if (
        !(await withinLimit(req.payload, 'two-factor', String(person.id), 10 * scale, 900)) ||
        !(await withinLimit(req.payload, 'two-factor-ip', clientIP(req.headers), 60 * scale, 900))
      )
        return json({ error: 'Too many attempts. Wait a few minutes and try again.' }, 429)
      const input = await body(req)
      const result = await checkSecondFactor(req.payload, person.id, input)
      const usedRecovery = typeof input.recoveryCode === 'string' && input.recoveryCode !== ''
      await audit(req.payload, {
        action: result.ok ? 'second-step' : 'second-step-refused',
        actor: person,
        summary: !result.ok
          ? `${usedRecovery ? 'Recovery code' : 'Two-step code'} refused`
          : result.recoveryCodes
            ? 'Turned on two-step sign-in'
            : usedRecovery
              ? 'Signed in with a recovery code'
              : 'Entered a two-step code',
        target: { collection: 'users', id: person.id },
        headers: req.headers,
      })
      if (!result.ok) return json({ error: result.error }, result.status)
      return json({ ok: true, recoveryCodes: result.recoveryCodes }, 200, [
        markerCookie(person._sid, person.id),
      ])
    }
    return json({ ok: true }, 200, [markerCookie(person._sid, person.id)])
  },
}

// DELETE: signs out a session that has not completed the second step.
const signOut: Endpoint = {
  path: '/two-factor',
  method: 'delete',
  handler: async (req) => {
    const person = await signedInPerson(req.payload, req.headers)
    if (person?._sid) await endSession(req.payload, person.id, person._sid)
    const users = req.payload.collections.users.config
    return json({ ok: true }, 200, [
      generateExpiredPayloadCookie({
        collectionAuthConfig: users.auth,
        cookiePrefix: req.payload.config.cookiePrefix,
      }),
      clearMarkerCookie(),
    ])
  },
}

// POST: a fresh set of recovery codes for the signed-in person (the old ones stop working).
const recoveryCodes: Endpoint = {
  path: '/two-factor/recovery-codes',
  method: 'post',
  handler: async (req) => {
    if (!req.user || !needsSecondFactor(req.user)) return json({ error: 'Not allowed.' }, 403)
    if (!(await recentlySignedIn(req)))
      return json(
        {
          error:
            'For your safety, sign out and sign in again, then make new codes within 15 minutes.',
        },
        403,
      )
    if (!(await enrolled(req.payload, req.user.id)))
      return json({ error: 'Two-step sign-in is not set up yet.' }, 400)
    const codes = await replaceRecoveryCodes(req.payload, req.user.id)
    await audit(req.payload, {
      action: 'recovery-codes',
      actor: req.user,
      summary: 'Made new recovery codes (the old ones stopped working)',
      target: { collection: 'users', id: req.user.id },
      headers: req.headers,
    })
    return json({ recoveryCodes: codes })
  },
}

// POST: an administrator resets someone's two-step sign-in (a lost phone). They set it up again
// at their next sign-in; their current sessions end.
const reset: Endpoint = {
  path: '/:id/two-factor-reset',
  method: 'post',
  handler: async (req) => {
    if (req.user?.collection !== 'users' || req.user.role !== 'admin')
      return json({ error: 'Only administrators can reset two-step sign-in.' }, 403)
    const id = String(req.routeParams?.id || '')
    const target = await req.payload
      .findByID({ collection: 'users', id, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!target) return json({ error: 'Not found.' }, 404)
    await resetSecondFactor(req.payload, target.id)
    const own = String(target.id) === String(req.user.id)
    await audit(req.payload, {
      action: 'two-factor-reset',
      actor: req.user,
      summary: `Reset two-step sign-in for ${own ? 'their own account' : target.email} and ended ${own ? 'their' : 'that person’s'} sessions`,
      target: { collection: 'users', id: target.id },
      headers: req.headers,
    })
    return json({ ok: true }, 200, own ? [clearMarkerCookie()] : [])
  },
}

export const twoFactorEndpoints = [status, verify, signOut, recoveryCodes, reset]
