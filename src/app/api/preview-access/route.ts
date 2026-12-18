import { cms, currentUser } from '@/lib/cms'
import { codePreview, codePreviewMessage } from '@/lib/code-preview'
import { json, sameOrigin } from '@/lib/ai-live/http'
import { defaultShareDays, makeShareToken, previewPolicy, shareDays } from '@/lib/preview-access'

// Overview → Preview access. Staff make share links; administrators choose private or public and
// revoke every link at once. See src/lib/preview-access.ts.
async function staff() {
  const user = await currentUser()
  return user && (user.role === 'admin' || user.role === 'editor') ? user : null
}
export async function GET() {
  const user = await staff()
  if (!user) return json({ error: 'Sign in first.' }, 401)
  const policy = await previewPolicy(await cms())
  return Response.json(
    { access: policy.access, canManage: user.role === 'admin', shareDays, defaultShareDays },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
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
    access?: string
  }
  const policy = await previewPolicy(payload)
  if (body.action === 'share') {
    const days = (shareDays as readonly number[]).includes(Number(body.days))
      ? Number(body.days)
      : defaultShareDays
    const { token, expires } = makeShareToken(policy.epoch, days)
    return json({
      url: `${new URL(request.url).origin}/preview?share=${token}`,
      expires: expires.toISOString(),
    })
  }
  if (user.role !== 'admin')
    return json({ error: 'Only an administrator can change who sees Preview.' }, 403)
  if (body.action === 'access' && (body.access === 'private' || body.access === 'public')) {
    await payload.updateGlobal({
      slug: 'publication',
      data: { previewAccess: body.access },
      overrideAccess: true,
    })
    return json({ access: body.access })
  }
  if (body.action === 'revoke') {
    await payload.updateGlobal({
      slug: 'publication',
      data: { previewShareEpoch: policy.epoch + 1 },
      overrideAccess: true,
    })
    return json({ revoked: true })
  }
  return json({ error: 'Unknown action.' }, 400)
}
