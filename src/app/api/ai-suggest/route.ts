import { APIError } from 'payload'
import { cms, currentUser } from '@/lib/cms'
import { aiProvider } from '@/lib/ai/runtime'
import { acceptSuggestion, canSuggest, suggest } from '@/lib/ai/suggest-run'
import { enabledLocales } from '@/lib/locales'

// AI suggestions (src/editor/Suggestions.tsx). GET: whether suggestions are on and which
// languages a record can be translated into. POST { action: 'suggest', collection, id, kind,
// locale, targetLocale? } asks the AI; POST { action: 'accept', ..., suggestion,
// expectedUpdatedAt } writes one as a draft through the AI change log. Nothing is published.
export async function GET() {
  const user = await currentUser()
  if (!user || user.role === 'ai') return Response.json({ error: 'Sign in.' }, { status: 401 })
  const payload = await cms()
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
  return Response.json({
    enabled: process.env.AI_ENABLED === 'true' && Boolean(aiProvider().suggest),
    allowed: canSuggest(user),
    languages: enabledLocales(settings as { languages?: unknown }),
  })
}

const pauses = {
  limit: 'Today’s AI suggestions have all been used. You can still edit by hand.',
  budget:
    'The AI budget for today or this month has been used, so suggestions are paused. You can still edit by hand.',
  off: 'AI suggestions are off on this site. You can still edit by hand.',
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const user = await currentUser()
  if (!user || user.role === 'ai') return Response.json({ error: 'Sign in.' }, { status: 401 })
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return Response.json({ error: 'Invalid request.' }, { status: 400 })
  const payload = await cms()
  const args = {
    collection: body.collection,
    id: body.id,
    kind: body.kind,
    locale: body.locale,
    targetLocale: body.targetLocale,
  }
  try {
    if (body.action === 'suggest') {
      const result = await suggest(payload, user, args)
      if (result.status !== 'ok')
        return Response.json(
          { error: pauses[result.status], paused: result.status },
          { status: result.status === 'off' ? 503 : 429 },
        )
      return Response.json(result)
    }
    if (body.action === 'accept')
      return Response.json(
        await acceptSuggestion(payload, user, {
          ...args,
          suggestion: body.suggestion,
          expectedUpdatedAt: body.expectedUpdatedAt,
        }),
      )
    return Response.json({ error: 'Unknown action.' }, { status: 400 })
  } catch (error) {
    if (error instanceof APIError)
      return Response.json({ error: error.message }, { status: error.status })
    // The AI service failing never stops editing by hand.
    payload.logger.error({ err: error }, 'AI suggestions failed')
    return Response.json(
      { error: 'The AI service didn’t answer. Try again later, or edit by hand.' },
      { status: 502 },
    )
  }
}
