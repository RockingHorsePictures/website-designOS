import { cms, currentUser } from '@/lib/cms'
import { readStoredFile } from '@/cms/storage/exists'
import { describeImage } from '@/lib/ai/spend'
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return Response.json({ error: 'Sign in first.' }, { status: 401 })
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  if (process.env.AI_ENABLED !== 'true')
    return Response.json({
      text: '',
      reason: 'Automatic descriptions are disabled. Enter a description manually.',
    })
  const payload = await cms()
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id < 1)
    return Response.json({ error: 'Unknown image.' }, { status: 400 })
  const media = await payload
    .findByID({ collection: 'media', id, user, overrideAccess: false })
    .catch(() => null)
  if (!media) return Response.json({ error: 'Unknown image.' }, { status: 404 })
  if (media.decorative)
    return Response.json({ text: '', reason: 'Decorative images use an empty description.' })
  if (!media.filename || !media.mimeType?.startsWith('image/'))
    return Response.json({ error: 'No image available.' }, { status: 400 })
  try {
    // Straight from storage: with Blob, the record's address is the site's own file route, which
    // the server cannot fetch with the person's session.
    const bytes = await readStoredFile(payload, 'media', media)
    if (bytes.length > 8_000_000)
      return Response.json(
        { error: 'Use an image under 8 MB for automatic descriptions.' },
        { status: 400 },
      )
    // The limits are spent only once the request can actually reach the provider.
    const described = await describeImage(payload, {
      image: { base64: bytes.toString('base64'), mimeType: media.mimeType },
      context: media.context || media.caption || '',
      approvedFacts: [],
    })
    if (described.status === 'limit')
      return Response.json(
        { error: 'Daily automatic-description limit reached. You can still edit manually.' },
        { status: 429 },
      )
    if (described.status === 'budget')
      return Response.json(
        {
          error:
            'The AI budget for today or this month has been used, so automatic descriptions are paused. You can still edit manually.',
        },
        { status: 429 },
      )
    if (described.status !== 'ok')
      return Response.json({
        text: '',
        reason: 'Automatic descriptions are disabled. Enter a description manually.',
      })
    const { text, needsReview, reason } = described.result
    return Response.json({ text, needsReview, reason })
  } catch {
    return Response.json(
      { error: 'Automatic description unavailable. Manual descriptions are still available.' },
      { status: 503 },
    )
  }
}
