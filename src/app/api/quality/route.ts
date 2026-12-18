import { cms, currentUser } from '@/lib/cms'
import { auditContent, type Finding } from '@/lib/quality'
import { compositionMedia } from '@/editor/registry/schema'
import { readComposition } from '@/editor/registry/diagnose'
import { contentCollections, type ContentCollection } from '@/lib/urls'
import { schemaFor, type SearchDoc } from '@/lib/search/metadata'
import { defaultLocale, isLocale } from '@/lib/locales'
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return Response.json({ error: 'Sign in to run quality checks.' }, { status: 401 })
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const body = (await request.json().catch(() => null)) as {
    collection: ContentCollection
    data: SearchDoc
    locale?: string
  } | null
  if (!body || typeof body !== 'object')
    return Response.json({ error: 'Invalid document.' }, { status: 400 })
  const { collection, data, locale } = body
  if (!contentCollections.includes(collection) || !data || typeof data !== 'object')
    return Response.json({ error: 'Invalid document.' }, { status: 400 })
  const payload = await cms()
  if (typeof data.heroMedia?.image === 'number')
    data.heroMedia.image = await payload.findByID({
      collection: 'media',
      id: data.heroMedia.image,
      overrideAccess: false,
      user,
    })
  const composition =
    'composition' in data && data.composition ? readComposition(data.composition).composition : null
  const ids = composition ? compositionMedia(composition) : []
  const media = ids.length
    ? (
        await payload.find({
          collection: 'media',
          where: { id: { in: ids } },
          limit: ids.length,
          depth: 0,
          user,
          overrideAccess: false,
        })
      ).docs
    : []
  const findings: Finding[] = auditContent(data, {
    media: Object.fromEntries(media.map((m) => [m.id, m])),
    strategy: await payload.findGlobal({
      slug: 'search-profile',
      depth: 0,
      user,
      overrideAccess: false,
    }),
    lang: isLocale(locale) ? locale : defaultLocale,
  })
  for (const fact of data.evidence || []) {
    const record =
      typeof fact === 'object'
        ? fact
        : await payload
            .findByID({ collection: 'approved-facts', id: fact, user, overrideAccess: false })
            .catch(() => null)
    if (
      !record ||
      record.verification !== 'verified' ||
      (record.reviewAt && new Date(record.reviewAt) < new Date())
    )
      findings.push({
        level: 'warning',
        field: 'evidence',
        message: 'A supporting fact is unverified, unavailable or due for review.',
      })
  }
  return Response.json({
    findings,
    schema: schemaFor(
      data,
      collection,
      await payload.findGlobal({ slug: 'site-settings' }),
      composition,
    ),
  })
}
