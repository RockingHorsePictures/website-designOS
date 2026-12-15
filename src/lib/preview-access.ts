import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

// Who may see /preview and the files only the Preview release shows. Private by default: people
// signed in to the admin, and anyone holding an unexpired share link. Revoking bumps an epoch that
// every link carries, so all earlier links stop working at once. Live is always public.
export const shareCookie = 'designos_preview_share'
export const shareDays = [1, 7, 30] as const
export const defaultShareDays = 7

const key = () =>
  Buffer.from(
    hkdfSync('sha256', process.env.PAYLOAD_SECRET || '', 'designos', 'preview-share-link', 32),
  )
const sign = (body: string) => createHmac('sha256', key()).update(body).digest()

export function makeShareToken(epoch: number, days: number, now = Date.now()) {
  const expires = Math.floor(now / 1000) + Math.round(days * 86_400)
  const body = `${expires}.${epoch}`
  return { token: `${body}.${sign(body).toString('base64url')}`, expires: new Date(expires * 1000) }
}

export function verifyShareToken(
  token: string | null | undefined,
  epoch: number,
  now = Date.now(),
) {
  const match = /^(\d{1,12})\.(\d{1,15})\.([A-Za-z0-9_-]{43})$/.exec(token || '')
  if (!match) return null
  const [, expires, tokenEpoch, signature] = match
  // Compare the text, not decoded bytes: a 43-character base64url string has two spare bits, so
  // decoding would accept four spellings of one signature.
  const given = Buffer.from(signature)
  const expected = Buffer.from(sign(`${expires}.${tokenEpoch}`).toString('base64url'))
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  if (Number(tokenEpoch) !== epoch || Number(expires) * 1000 <= now) return null
  return { expires: new Date(Number(expires) * 1000) }
}

export type PreviewPolicy = { access: 'private' | 'public'; epoch: number }
export async function previewPolicy(payload: Payload): Promise<PreviewPolicy> {
  const db = (payload.db as unknown as PostgresAdapter).drizzle
  const row = (
    await db.execute(sql`SELECT preview_access, preview_share_epoch FROM publication LIMIT 1`)
  ).rows[0] as { preview_access?: string | null; preview_share_epoch?: number | null } | undefined
  return {
    access: row?.preview_access === 'public' ? 'public' : 'private',
    epoch: Number(row?.preview_share_epoch) || 0,
  }
}

export function cookieValue(cookieHeader: string | null | undefined, name: string) {
  for (const part of (cookieHeader || '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}

// Whether a visitor who is not signed in may see Preview (the page or its files).
export async function previewOpen(payload: Payload, cookieHeader: string | null | undefined) {
  const policy = await previewPolicy(payload)
  if (policy.access === 'public') return true
  return Boolean(verifyShareToken(cookieValue(cookieHeader, shareCookie), policy.epoch))
}
