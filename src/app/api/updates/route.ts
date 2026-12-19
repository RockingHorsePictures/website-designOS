import { cms, currentUser } from '@/lib/cms'
import { codePreview, codePreviewMessage } from '@/lib/code-preview'
import { json, sameOrigin } from '@/lib/ai-live/http'
import {
  UpdateError,
  checkNow,
  installUpdate,
  removeKey,
  saveKey,
  updatesState,
} from '@/lib/site-updates'

// Overview → Updates (src/lib/site-updates.ts). Administrators only: AI accounts have their own
// role and never pass this check.
async function administrator() {
  const user = await currentUser()
  return user && user.role === 'admin' ? user : null
}
const noStore = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const user = await administrator()
  if (!user) return json({ error: 'Only an administrator can manage updates.' }, 403)
  const fresh = new URL(request.url).searchParams.has('fresh')
  return Response.json(await updatesState(await cms(), { fresh }), { headers: noStore })
}

export async function POST(request: Request) {
  if (codePreview()) return json({ error: codePreviewMessage() }, 403)
  if (!sameOrigin(request)) return json({ error: 'Invalid origin.' }, 403)
  const user = await administrator()
  if (!user) return json({ error: 'Only an administrator can manage updates.' }, 403)
  const payload = await cms()
  const body = (await request.json().catch(() => ({}))) as { action?: string; key?: string }
  try {
    if (body.action === 'save-key' && typeof body.key === 'string')
      await saveKey(payload, body.key.slice(0, 400), user, request.headers)
    else if (body.action === 'remove-key') await removeKey(payload, user, request.headers)
    else if (body.action === 'check') await checkNow(payload)
    else if (body.action === 'install') await installUpdate(payload, user, request.headers)
    else return json({ error: 'Unknown action.' }, 400)
  } catch (error) {
    if (error instanceof UpdateError) return json({ error: error.message }, error.status)
    throw error
  }
  return Response.json(await updatesState(payload, { fresh: true }), { headers: noStore })
}
