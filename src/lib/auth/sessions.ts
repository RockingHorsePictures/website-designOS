import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { clientIP } from '../rate-limit'

// Signed-in sessions, for the account screen: which devices are signed in, and ending them.
// Payload keeps each session in users_sessions (id, created, expiry); session-details adds what
// it came from. Ending a session deletes its users_sessions row, so its token stops working at
// once, on every server.

const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle

// "Edge on Windows", "Safari on iPhone", or "A script or app" for non-browsers.
export function describeDevice(userAgent: string | null | undefined) {
  const ua = userAgent || ''
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\/|FxiOS\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua) && /Version\//.test(ua)
            ? 'Safari'
            : null
  const system = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /CrOS/.test(ua)
          ? 'ChromeOS'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Mac OS X|Macintosh/.test(ua)
              ? 'macOS'
              : /Linux/.test(ua)
                ? 'Linux'
                : null
  if (!browser) return 'A script or app'
  return system ? `${browser} on ${system}` : browser
}

// The session ID inside a token Payload has just signed (no verification needed: it is ours).
export function sessionIDFromToken(token: string) {
  try {
    const body = JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8'))
    return typeof body.sid === 'string' ? body.sid : null
  } catch {
    return null
  }
}

export type SignInMethod = 'password' | 'google' | 'setup'

// Notes what a new session came from, and forgets details of this person's ended sessions.
export async function recordSession(
  payload: Payload,
  session: { sid: string; userId: number | string; headers?: Headers; method: SignInMethod },
) {
  const ip = session.headers ? clientIP(session.headers) : null
  try {
    await db(payload).execute(sql`
      INSERT INTO session_details (sid, user_id, device, ip, method, updated_at, created_at)
      VALUES (${session.sid}, ${session.userId},
              ${describeDevice(session.headers?.get('user-agent'))},
              ${ip && ip !== 'direct' && ip !== 'unknown' ? ip.slice(0, 64) : null},
              ${session.method}, now(), now())
      ON CONFLICT (sid) DO NOTHING`)
    // (The new session itself may not be committed yet: Payload's login is still in its
    // transaction, so it is kept by name.)
    await db(payload).execute(sql`
      DELETE FROM session_details WHERE user_id = ${session.userId} AND sid <> ${session.sid}
        AND sid NOT IN (SELECT id FROM users_sessions WHERE _parent_id = ${session.userId})`)
  } catch (error) {
    // The list is a convenience: a sign-in never fails because of it.
    payload.logger.error({ err: error, msg: 'Session details not recorded.' })
  }
}

export type SessionSummary = {
  id: string
  signedInAt: string | null
  expiresAt: string
  device: string
  ip: string | null
  method: SignInMethod | null
  current: boolean
}

// This person's sessions that have not expired, newest first.
export async function listSessions(
  payload: Payload,
  userId: number | string,
  currentSid?: string | null,
): Promise<SessionSummary[]> {
  const { rows } = await db(payload).execute(sql`
    SELECT s.id, s.created_at, s.expires_at, d.device, d.ip, d.method
      FROM users_sessions s LEFT JOIN session_details d ON d.sid = s.id
     WHERE s._parent_id = ${userId} AND s.expires_at > now()
     ORDER BY s.created_at DESC NULLS LAST`)
  return (rows as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    signedInAt: row.created_at ? new Date(String(row.created_at)).toISOString() : null,
    expiresAt: new Date(String(row.expires_at)).toISOString(),
    device: typeof row.device === 'string' ? row.device : 'Unknown device',
    ip: typeof row.ip === 'string' ? row.ip : null,
    method: (row.method as SignInMethod) || null,
    current: Boolean(currentSid) && row.id === currentSid,
  }))
}

// Ends one session, or all of them (optionally keeping one). Returns how many ended.
export async function endSessions(
  payload: Payload,
  userId: number | string,
  which: { sid: string } | { except?: string | null },
) {
  const { rows } =
    'sid' in which
      ? await db(payload).execute(sql`
          DELETE FROM users_sessions WHERE _parent_id = ${userId} AND id = ${which.sid}
          RETURNING id`)
      : await db(payload).execute(sql`
          DELETE FROM users_sessions WHERE _parent_id = ${userId}
            AND id <> ${which.except || ''} RETURNING id`)
  const ended = (rows as { id: string }[]).map((row) => row.id)
  if (ended.length)
    await db(payload).execute(sql`
      DELETE FROM session_details WHERE sid IN (${sql.join(
        ended.map((sid) => sql`${sid}`),
        sql`, `,
      )})`)
  return ended.length
}
