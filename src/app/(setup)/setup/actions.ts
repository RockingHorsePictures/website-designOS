'use server'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cms } from '@/lib/cms'
import { initializeSite } from '@/lib/setup'
import { codePreview, codePreviewMessage } from '@/lib/code-preview'
import { startSession } from '@/lib/auth/session'
import { recordSession } from '@/lib/auth/sessions'
import { googleEnabled } from '@/lib/auth/google'
import { clientIP, withinLimit } from '@/lib/rate-limit'
import { setupCodeStrong } from '@/lib/setup-code'
import { breachedMessage } from '@/lib/auth/breached-password'

export type SetupState = { error?: string }
async function releaseSetupClaim(payload: Awaited<ReturnType<typeof cms>>) {
  const { sql } = await import('@payloadcms/db-postgres')
  await (
    payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
  ).drizzle.execute(sql`DELETE FROM designos_rate_limits WHERE bucket = 'setup-claim'`)
}
// The owner chooses DESIGNOS_SETUP_CODE when deploying. Local development needs no code.
export const setupCodeRequired = async () => process.env.SITE_ENV !== 'local'
const sameCode = (given: string, expected: string) => {
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

export async function createOwner(_: SetupState, form: FormData): Promise<SetupState> {
  if (codePreview()) return { error: codePreviewMessage() }
  const payload = await cms()
  // Per network address, and a ceiling across all addresses so spread-out guessing stalls too.
  if (
    !(await withinLimit(payload, 'setup', clientIP(await headers()), 10, 900)) ||
    !(await withinLimit(payload, 'setup-all', 'all', 30, 3600))
  )
    return { error: 'Too many attempts. Wait a few minutes and try again.' }
  if ((await payload.count({ collection: 'users', overrideAccess: true })).totalDocs)
    return { error: 'This website is already set up. Sign in at /admin.' }
  const expected = process.env.DESIGNOS_SETUP_CODE || ''
  if (await setupCodeRequired()) {
    if (!setupCodeStrong(expected))
      return { error: 'Set DESIGNOS_SETUP_CODE to 16 or more random characters first (see below).' }
    if (!sameCode(String(form.get('code') || ''), expected))
      return { error: 'That setup code is not correct.' }
  }
  const name = String(form.get('name') || '')
    .trim()
    .slice(0, 120)
  const email = String(form.get('email') || '')
    .trim()
    .toLowerCase()
  const company = String(form.get('company') || '')
    .trim()
    .slice(0, 120)
  const useGoogle = form.get('method') === 'google' && googleEnabled()
  const password = useGoogle
    ? randomBytes(32).toString('base64url')
    : String(form.get('password') || '')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' }
  if (!company) return { error: 'Enter your company or website name.' }
  if (!useGoogle && password.length < 12)
    return { error: 'Choose a password of at least 12 characters.' }
  // Only one setup can run: the first request claims it, a concurrent one is turned away.
  if (!(await withinLimit(payload, 'setup-claim', 'owner', 1, 3600)))
    return { error: 'Setup is already in progress. Reload in a minute.' }
  try {
    const user = await initializeSite(payload, { name, email, password, company })
    if (useGoogle) redirect('/api/auth/google?next=/admin')
    // A password session: the owner sets up two-step sign-in next (/two-factor).
    const { cookie, sid } = await startSession(payload, { ...user, collection: 'users' })
    if (sid)
      await recordSession(payload, {
        sid,
        userId: user.id,
        headers: await headers(),
        method: 'setup',
      })
    const [pair, ...attributes] = cookie.split(/;\s*/)
    const [cookieName, ...value] = pair.split('=')
    const options = Object.fromEntries(
      attributes.map((a) => {
        const [k, v] = a.split('=')
        return [k.toLowerCase(), v ?? true]
      }),
    )
    ;(await cookies()).set(cookieName, value.join('='), {
      httpOnly: true,
      path: String(options.path || '/'),
      sameSite: 'lax',
      secure: Boolean(options.secure),
      ...(options.expires ? { expires: new Date(String(options.expires)) } : {}),
    })
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw error
    await releaseSetupClaim(payload)
    if ((error as Error).message === breachedMessage) return { error: breachedMessage }
    return { error: 'The administrator could not be created. Check the details and try again.' }
  }
  // Straight to setting up two-step sign-in (the admin would send them there anyway).
  redirect(`/two-factor?next=${encodeURIComponent('/admin?welcome=1')}`)
}
