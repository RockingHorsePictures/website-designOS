import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { APIError, type Payload } from 'payload'
import { siteOrigin } from '../urls'
import { purposeKey } from '../keys'
import { audit } from '../audit'
import { securityAlert } from '../security-alerts'
import { keyDays, keyExpiry, newKeyExpiry, remindDays } from './expiry'

// Connecting an AI coding tool to the live site, without passwords or database credentials:
//   1. the tool asks for a connection and gets a short code plus a private secret;
//   2. an administrator opens /connect-ai, types the code their own tool shows, checks where the
//      request came from and approves it (every administrator is emailed);
//   3. the tool collects a key for the site's "AI — live site" account, once.
// The account reads the workspace and, only while the owner allows AI edits, saves drafts. It can
// never save a Preview, publish, approve, unlock or delete (src/cms/protection.ts).

const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle
const minutes = 15
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const sealKey = () => purposeKey('ai-connect-seal')
function seal(text: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', sealKey(), iv)
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.')
}
function unseal(value: string) {
  const [iv, tag, data] = value.split('.').map((p) => Buffer.from(p, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', sealKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}
type Row = {
  code: string
  secret_hash: string
  label: string
  status: string
  sealed_key: string | null
  created_at: string
  ip: string | null
  user_agent: string | null
}
export type Requester = { ip?: string | null; userAgent?: string | null }
type Approver = { id?: number | string; email?: string | null; role?: string | null }
async function find(payload: Payload, code: string) {
  await db(payload).execute(
    sql`DELETE FROM designos_ai_connect WHERE created_at < now() - make_interval(mins => ${minutes})`,
  )
  const { rows } = await db(payload).execute(
    sql`SELECT * FROM designos_ai_connect WHERE code = ${code.toUpperCase().trim()}`,
  )
  return rows[0] as Row | undefined
}

export async function startConnection(payload: Payload, label: string, from: Requester = {}) {
  const random = randomBytes(8)
  const raw = [...random].map((b) => alphabet[b % alphabet.length]).join('')
  const code = `${raw.slice(0, 4)}-${raw.slice(4)}`
  const secret = randomBytes(32).toString('base64url')
  await db(payload)
    .execute(sql`INSERT INTO designos_ai_connect (code, secret_hash, label, ip, user_agent)
    VALUES (${code}, ${hash(secret)}, ${label.slice(0, 80) || 'AI coding tool'},
      ${from.ip?.slice(0, 64) || null}, ${from.userAgent?.slice(0, 200) || null})`)
  return { code, secret, expiresInMinutes: minutes }
}

// What the administrator checks before approving: who asked, from where, how long ago, and
// whether approving replaces the tool that is connected now.
export async function pendingConnection(payload: Payload, code: string) {
  const row = await find(payload, code)
  if (!row || row.status !== 'pending') return null
  return {
    code: row.code,
    label: row.label,
    ip: row.ip,
    userAgent: row.user_agent,
    minutesAgo: Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 60_000)),
    replacesConnection: (await aiStatus(payload)).connected,
  }
}

// Every administrator hears about a new AI connection, so one that was not theirs is noticed.
function connectedAlert(payload: Payload, row: Row, approver: Approver, site: string) {
  return securityAlert(
    payload,
    {
      action: 'ai-connected',
      summary: `Connected an AI tool (${row.label}${row.ip ? `, requested from ${row.ip}` : ''})`,
      actor: approver.id ? approver : null,
      target: { collection: 'users' },
      detail: { tool: row.label, ip: row.ip, userAgent: row.user_agent },
    },
    {
      subject: 'An AI tool was connected',
      lines: [
        `${approver.email || 'An administrator'} connected an AI tool to ${site}.`,
        '',
        `Tool: ${row.label}`,
        `Requested from: ${row.ip || 'unknown address'}`,
        `Browser or tool: ${row.user_agent || 'unknown'}`,
        '',
        'It can read the workspace, and save drafts only while AI edits are allowed. It replaced any earlier AI connection.',
        `If you did not expect this, disconnect it now: ${site}/admin (Overview → AI editing → Disconnect).`,
      ],
    },
    { site },
  )
}

// The site's single live AI account (created on first approval).
export async function liveAIUser(payload: Payload, create = false) {
  const found = (
    await payload.find({
      collection: 'users',
      where: { aiConnection: { equals: 'live' } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      showHiddenFields: true,
    })
  ).docs[0]
  if (found || !create) return found || null
  return payload.create({
    collection: 'users',
    overrideAccess: true,
    data: {
      name: 'AI — live site',
      email: `designos-ai-live-${randomBytes(8).toString('hex')}@connection.invalid`,
      password: randomBytes(48).toString('base64url'),
      role: 'ai',
      aiReadOnly: true,
      aiConnection: 'live',
    },
  })
}

export async function decideConnection(
  payload: Payload,
  code: string,
  allow: boolean,
  approver: Approver = {},
  site = siteOrigin(),
) {
  const row = await find(payload, code)
  if (!row || row.status !== 'pending')
    throw new APIError(
      'This connection request has expired. Start it again from your AI tool.',
      410,
    )
  if (!allow) {
    await db(payload).execute(
      sql`UPDATE designos_ai_connect SET status = 'denied' WHERE code = ${row.code}`,
    )
    await audit(payload, {
      action: 'ai-connection-refused',
      summary: `Refused an AI connection request (${row.label}${row.ip ? `, from ${row.ip}` : ''})`,
      actor: approver.id ? approver : null,
    })
    return { allowed: false }
  }
  const user = await liveAIUser(payload, true)
  // A new key replaces any earlier one: only the most recently approved tool stays connected. It
  // starts read-only: edits the owner allowed were allowed for the tool connected then.
  const key = randomBytes(32).toString('hex')
  await payload.update({
    collection: 'users',
    id: user!.id,
    overrideAccess: true,
    data: {
      aiReadOnly: true,
      aiWriteUntil: null,
      enableAPIKey: true,
      apiKey: key,
      aiKeyExpiresAt: newKeyExpiry().toISOString(),
      aiKeyReminded: false,
    } as never,
  })
  await db(payload)
    .execute(sql`UPDATE designos_ai_connect SET status = 'approved', sealed_key = ${seal(key)}
    WHERE code = ${row.code}`)
  await connectedAlert(payload, row, approver, site)
  return { allowed: true }
}

export async function collectConnection(payload: Payload, code: string, secret: string) {
  const row = await find(payload, code)
  if (!row) return { status: 'expired' as const }
  const a = Buffer.from(row.secret_hash)
  const b = Buffer.from(hash(secret || ''))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { status: 'expired' as const }
  if (row.status === 'pending') return { status: 'pending' as const }
  await db(payload).execute(sql`DELETE FROM designos_ai_connect WHERE code = ${row.code}`)
  if (row.status !== 'approved' || !row.sealed_key) return { status: 'denied' as const }
  return { status: 'approved' as const, key: unseal(row.sealed_key) }
}

// Overview → AI editing. `until` null turns AI edits off (the connection stays, read-only).
export async function setAIEditing(payload: Payload, until: Date | null) {
  const user = await liveAIUser(payload)
  if (!user) throw new APIError('Connect your AI first (see Overview → AI editing).', 400)
  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: { aiReadOnly: until === null, aiWriteUntil: until ? until.toISOString() : null },
  })
}

export async function disconnectAI(payload: Payload) {
  const user = await liveAIUser(payload)
  if (!user) return
  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: {
      enableAPIKey: false,
      apiKey: null,
      aiReadOnly: true,
      aiWriteUntil: null,
      aiKeyExpiresAt: null,
    } as never,
  })
}

export async function aiStatus(payload: Payload) {
  const user = (await liveAIUser(payload)) as
    | ({
        enableAPIKey?: boolean | null
        aiReadOnly?: boolean | null
        aiWriteUntil?: string | null
        aiKeyExpiresAt?: string | null
      } & object)
    | null
  const until = user?.aiWriteUntil ? new Date(user.aiWriteUntil) : null
  const editing = Boolean(user && !user.aiReadOnly && until && until.getTime() > Date.now())
  const { rows } = await db(payload).execute(sql`SELECT max(at) AS last FROM designos_ai_changes`)
  const connected = Boolean(user?.enableAPIKey)
  return {
    connected,
    // When the key stops working, and whether it is time to renew (src/lib/ai-live/expiry.ts).
    key: connected ? keyExpiry(user?.aiKeyExpiresAt) : null,
    editingUntil: editing ? until!.toISOString() : null,
    lastChange: ((rows[0] as { last?: string | null }) || {}).last || null,
  }
}

// One click by an administrator: the same key works for another 90 days (also after it expired).
export async function renewAIKey(payload: Payload) {
  const user = await liveAIUser(payload)
  if (!user || !(user as { enableAPIKey?: boolean | null }).enableAPIKey)
    throw new APIError('There is no AI connection to renew. Connect your AI first.', 400)
  const expiresAt = newKeyExpiry()
  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: { aiKeyExpiresAt: expiresAt.toISOString(), aiKeyReminded: false } as never,
  })
  return expiresAt
}

// From 14 days before the key expires, administrators are emailed once, the next time the AI
// uses it (Overview shows the reminder too). The tool is told in its status as well.
export async function remindIfExpiring(payload: Payload, site = siteOrigin()) {
  const user = (await liveAIUser(payload)) as
    | ({ aiKeyExpiresAt?: string | null; aiKeyReminded?: boolean | null; id: number } & object)
    | null
  if (!user || user.aiKeyReminded) return
  const key = keyExpiry(user.aiKeyExpiresAt)
  if (!key.renewSoon) return
  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: { aiKeyReminded: true } as never,
  })
  if (!process.env.SMTP_HOST) {
    payload.logger.info(`The AI connection key expires in ${key.daysLeft} days; renew it.`)
    return
  }
  const admins = await payload.find({
    collection: 'users',
    where: { role: { equals: 'admin' } },
    depth: 0,
    limit: 100,
    overrideAccess: true,
  })
  const to = admins.docs.map((u) => u.email).filter(Boolean)
  if (!to.length) return
  await payload
    .sendEmail({
      to: to.join(','),
      subject: `Renew your AI connection (${new URL(site).host})`,
      text: [
        `The AI connection to ${site} stops working on ${new Date(key.expiresAt!).toUTCString()} (in ${key.daysLeft} ${key.daysLeft === 1 ? 'day' : 'days'}).`,
        '',
        `AI connection keys last ${keyDays} days, so a lost or leaked key does not work for ever. To keep using it, open Overview → AI editing and choose Renew: ${site}/admin`,
        `If nobody uses it any more, let it expire, or Disconnect it there. (You are reminded from ${remindDays} days before.)`,
      ].join('\n'),
    })
    .catch(() => payload.logger.warn('The AI connection renewal reminder email failed.'))
}
