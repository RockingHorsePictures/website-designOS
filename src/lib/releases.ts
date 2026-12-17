import { APIError, createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { codePreview, codePreviewMessage } from './code-preview'
import { advisoryLock } from './transaction'
import { cancelScheduledPublish, scheduledAction } from './scheduled-publish'
import { audit } from './audit'
import { auditContent } from './quality'
import { indexable } from './search/metadata'
import { collectAssets } from './release-assets'
import { notifyIndexNow } from './search/indexnow'
import { contentCollections } from './urls'
import { releaseSearchIndex } from './site-search'
import type { SearchIndex } from './search-index'
import { publicFact, type PublicFact } from './public-facts'
import { docPath, pagePaths, type PageRow } from './page-paths'
import { defaultLocale, enabledLocales, localePath } from './locales'
import { designosVersion, releaseFormat } from './release-format'
import { channelRelease } from './release-cache'
import { revalidatePath } from 'next/cache'
import { siteCollections } from '../site/collections'
import { siteGlobals } from '../site/globals'

const coreReleaseCollections = [
  'pages',
  'posts',
  'categories',
  'blocks',
  'forms',
  'case-studies',
  'services',
  'team-members',
  'clients',
  'media',
  'fonts',
  'redirects',
] as const
const coreReleaseGlobals = ['theme', 'site-settings', 'navigation', 'search-profile'] as const
// Plus the site's own collections and globals marked `release: true` (src/site). They are typed as
// Design OS's: code that names a collection only ever names its own.
export const releaseCollections = [
  ...coreReleaseCollections,
  ...siteCollections.filter((c) => c.release).map((c) => c.slug),
] as unknown as typeof coreReleaseCollections
export const releaseGlobals = [
  ...coreReleaseGlobals,
  ...siteGlobals.filter((g) => g.release).map((g) => g.slug),
] as unknown as typeof coreReleaseGlobals
const draftCollections = ['pages', 'posts', 'case-studies', 'services']
export type ReleaseCollection = (typeof releaseCollections)[number]
export type ReleaseGlobal = (typeof releaseGlobals)[number]
export type SnapshotBody = {
  collections: Record<ReleaseCollection, Record<string, unknown>[]>
  globals: Record<ReleaseGlobal, Record<string, unknown>>
  // The site search index for this language, made when the release is saved (search-index.ts).
  // Optional: older releases have none, and /search builds one when it needs it.
  search?: SearchIndex
  // Approved Facts that can be cited, as the public may see them (src/lib/public-facts.ts):
  // never the whole record. Optional: older releases have none.
  facts?: PublicFact[]
}
// Format 1 stays readable by older app versions: the main language is the top-level body, and
// each additional language is a complete body under `translations` (fallbacks already applied).
export type Snapshot = SnapshotBody & {
  version: 1
  locale?: string
  translations?: Partial<Record<string, SnapshotBody>>
}
const idOf = (value: unknown) =>
  typeof value === 'object' && value ? (value as { id: number }).id : value
export const releaseID = (value: unknown): number | null =>
  typeof idOf(value) === 'number' ? (idOf(value) as number) : null

// The same transaction lock is used by release operations and protected asset operations.
export async function releaseLock(req: PayloadRequest) {
  await advisoryLock(req, 742193801)
}
// Internal evidence, approval records and delivery settings never enter a public release.
const privateKeys = new Set([
  'evidence',
  'protection',
  'aiAssisted',
  'claimsReviewed',
  'context',
  'altSource',
  'notify',
  'webhookURL',
  'webhookSecret',
  'storeSubmissions',
])
function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !privateKeys.has(key))
      .map(([key, item]) => [key, clean(item)]),
  )
}
// A record Save to Preview can't release yet, named and linked so it can be fixed.
export type PreviewProblem = {
  collection: string
  id: string
  title: string
  messages: string[]
  href: string
}
async function captureBody(
  payload: Payload,
  req: PayloadRequest,
  locale: string,
  audit: boolean,
  problems: PreviewProblem[] = [],
): Promise<SnapshotBody> {
  const body = { collections: {}, globals: {} } as SnapshotBody
  for (const collection of releaseCollections) {
    const result = await payload.find({
      collection,
      pagination: false,
      depth: 0,
      draft: draftCollections.includes(collection),
      locale: locale as never,
      fallbackLocale: defaultLocale as never,
      req,
    })
    if (audit && result.docs.length > 10000)
      throw new APIError('This site needs a larger release workflow before publishing.', 400)
    const docs = (result.docs as unknown as Record<string, unknown>[]).filter(
      (doc) => doc.active !== false && doc.includeInSite !== false && doc.isTemplate !== true,
    )
    // Nested pages' addresses as released: worked out from the pages this release holds, so a
    // page under one left out of the release sits at the top (src/lib/page-paths.ts).
    if (collection === 'pages') {
      const paths = pagePaths(docs as PageRow[])
      for (const doc of docs) doc.path = paths.get(String(doc.id))
    }
    if (audit && draftCollections.includes(collection))
      for (const doc of docs) {
        const errors = auditContent(doc as Parameters<typeof auditContent>[0]).filter(
          (f) => f.level === 'blocker',
        )
        if (errors.length)
          problems.push({
            collection,
            id: String(doc.id),
            title: String(doc.title || doc.slug || `#${doc.id}`),
            messages: errors.map((e) => e.message),
            href: `/admin/collections/${collection}/${doc.id}`,
          })
      }
    body.collections[collection] = docs.map(
      (doc) =>
        clean({ ...doc, ...('_status' in doc ? { _status: 'published' } : {}) }) as Record<
          string,
          unknown
        >,
    )
  }
  for (const slug of releaseGlobals) {
    const value = await payload.findGlobal({
      slug,
      depth: 0,
      locale: locale as never,
      fallbackLocale: defaultLocale as never,
      req,
    })
    body.globals[slug] =
      slug === 'search-profile' && 'allowSearchCrawlers' in value
        ? {
            allowSearchCrawlers: value.allowSearchCrawlers,
            allowAnswerEngines: value.allowAnswerEngines,
            allowTrainingCrawlers: value.allowTrainingCrawlers,
          }
        : (clean(value) as Record<string, unknown>)
  }
  const facts = await payload.find({
    collection: 'approved-facts',
    where: { verification: { equals: 'verified' }, citable: { equals: true } },
    pagination: false,
    depth: 0,
    req,
  })
  body.facts = (facts.docs as unknown as Record<string, unknown>[])
    .map(publicFact)
    .filter((fact): fact is PublicFact => !!fact)
  return body
}
export async function captureSite(payload: Payload, req: PayloadRequest): Promise<Snapshot> {
  return buildSnapshot(payload, req, true)
}
// The workspace as the next Preview would capture it, without the release checks (a home page,
// content problems, the size limit). For comparing with the Preview and Live (site-changes.ts).
export async function captureWorkspace(payload: Payload, req: PayloadRequest): Promise<Snapshot> {
  return buildSnapshot(payload, req, false)
}
async function buildSnapshot(
  payload: Payload,
  req: PayloadRequest,
  checks: boolean,
): Promise<Snapshot> {
  // Page passwords are kept as hashes inside releases so protected pages can be checked.
  req.context.designosCapture = true
  const problems: PreviewProblem[] = []
  const main = await captureBody(payload, req, defaultLocale, checks, problems)
  // Every record that needs fixing, not only the first.
  if (problems.length)
    throw new APIError(
      `${problems.length === 1 ? '1 record needs' : `${problems.length} records need`} fixing before Save to Preview: ${problems
        .map((p) => `${p.title} (${p.messages.join(' ')})`)
        .join('; ')}`,
      400,
      { problems },
      true,
    )
  const snapshot: Snapshot = { version: 1, locale: defaultLocale, ...main }
  const languages = enabledLocales(main.globals['site-settings']).filter((l) => l !== defaultLocale)
  if (languages.length) {
    snapshot.translations = {}
    for (const locale of languages)
      snapshot.translations[locale] = await captureBody(payload, req, locale, false)
  }
  if (checks && !main.collections.pages.some((doc) => doc.slug === 'home'))
    throw new APIError('Create a home page before saving a site Preview.', 400)
  // Keep only the uploads that released content uses (and that visitors may therefore fetch).
  const bodies = [main, ...Object.values(snapshot.translations || {})] as SnapshotBody[]
  const found = { media: new Set<number>(), fonts: new Set<number>() }
  for (const body of bodies) {
    for (const collection of releaseCollections)
      if (collection !== 'media' && collection !== 'fonts')
        for (const doc of body.collections[collection])
          collectAssets(doc, payload.collections[collection].config.fields, found)
    for (const slug of releaseGlobals)
      collectAssets(
        body.globals[slug],
        payload.config.globals.find((g) => g.slug === slug)!.fields,
        found,
      )
  }
  for (const body of bodies)
    for (const collection of ['media', 'fonts'] as const)
      body.collections[collection] = body.collections[collection].filter((doc) =>
        found[collection].has(Number(doc.id)),
      )
  if (checks && Buffer.byteLength(JSON.stringify(snapshot)) > 8 * 1024 * 1024)
    throw new APIError(
      'The release exceeds the 8 MB content limit. Split or reduce content before publishing.',
      400,
    )
  // Search indexes for each language, after the size check: they follow from the content.
  if (checks)
    for (const [locale, body] of [
      [defaultLocale, snapshot],
      ...Object.entries(snapshot.translations || {}),
    ] as [string, SnapshotBody][])
      body.search = releaseSearchIndex(body, locale)
  return snapshot
}
// Indexable public paths in a snapshot, with a change marker for each.
// Every indexable Live address, in every language the release has (`/fr/about` for French).
export function releasePaths(snapshot: Snapshot | null | undefined): Map<string, string> {
  const out = new Map<string, string>()
  if (!snapshot) return out
  const bodies: [string, SnapshotBody][] = [
    [snapshot.locale || defaultLocale, snapshot],
    ...(Object.entries(snapshot.translations || {}).filter(([, body]) => body) as [
      string,
      SnapshotBody,
    ][]),
  ]
  for (const [locale, body] of bodies)
    for (const collection of contentCollections)
      for (const doc of body.collections?.[collection] || []) {
        const path = docPath(collection, doc)
        if (indexable(doc as Parameters<typeof indexable>[0], path, true))
          out.set(localePath(path, locale), String(doc.updatedAt ?? ''))
      }
  return out
}
// Paths search engines should re-crawl when Live moves from one release to another.
export function changedPaths(before: Snapshot | null, after: Snapshot | null): string[] {
  const old = releasePaths(before)
  const next = releasePaths(after)
  const changed = [...next].filter(([path, marker]) => old.get(path) !== marker).map(([p]) => p)
  const removed = [...old.keys()].filter((path) => !next.has(path))
  return [...changed, ...removed]
}
async function releaseSnapshot(payload: Payload, req: PayloadRequest, value: unknown) {
  const id = releaseID(value)
  if (!id) return null
  const release = await payload.findByID({ collection: 'site-releases', id, depth: 0, req })
  return release.snapshot as Snapshot
}
// The Live or Preview release outside a page request (for example in API routes).
// Read once per server process and shared: never change it in place.
export async function currentSnapshot(payload: Payload, channel: 'live' | 'preview') {
  return (await channelRelease(payload, channel))?.snapshot ?? null
}
export async function changePublication(
  payload: Payload,
  user: NonNullable<PayloadRequest['user']>,
  action: string,
  expected: number | null,
  // For use-as-preview and restore: the saved release to use (release history on Overview).
  chosen: number | null = null,
) {
  if (codePreview()) throw new APIError(codePreviewMessage(), 403)
  if (!['admin', 'editor'].includes(user.role))
    throw new APIError('Only a person with an editor account can publish.', 403)
  const req = await createLocalReq({ user }, payload)
  req.transactionID =
    (await payload.db.beginTransaction({ isolationLevel: 'repeatable read' })) || undefined
  if (!req.transactionID) throw new Error('Publishing requires database transactions.')
  let notify: string[] = []
  try {
    await releaseLock(req)
    const state = await payload.findGlobal({ slug: 'publication', depth: 0, req })
    if (action === 'preview') {
      if (releaseID(state.previewRelease) !== expected)
        throw new APIError('Preview changed in another session. Refresh before saving.', 409)
      const snapshot = await captureSite(payload, req)
      const release = await payload.create({
        collection: 'site-releases',
        data: {
          label: `Site preview — ${new Date().toISOString()}`,
          formatVersion: releaseFormat,
          designosVersion,
          snapshot,
          createdBy: user.email,
        },
        req,
      })
      await payload.updateGlobal({ slug: 'publication', data: { previewRelease: release.id }, req })
      await audit(
        payload,
        {
          action: 'preview',
          summary: `Saved a site Preview (release #${release.id})`,
          target: { collection: 'site-releases', id: release.id },
        },
        req,
      )
    } else if (action === 'publish') {
      if (!expected || releaseID(state.previewRelease) !== expected)
        throw new APIError('Preview changed. Review the current Preview before publishing.', 409)
      notify = changedPaths(
        await releaseSnapshot(payload, req, state.liveRelease),
        await releaseSnapshot(payload, req, expected),
      )
      await payload.updateGlobal({
        slug: 'publication',
        data: {
          liveRelease: expected,
          liveChangedAt: new Date().toISOString(),
          changedBy: user.email,
        },
        req,
      })
      await audit(
        payload,
        {
          action: 'publish',
          summary: `Published release #${expected} to the live site`,
          target: { collection: 'site-releases', id: expected },
        },
        req,
      )
    } else if (action === 'use-as-preview' || action === 'restore' || action === scheduledAction) {
      // A saved release from history becomes the Preview, or goes back on Live (a rollback), or a
      // scheduled publish puts the reviewed release on Live (src/lib/scheduled-publish.ts).
      const current = releaseID(
        action === 'use-as-preview' ? state.previewRelease : state.liveRelease,
      )
      if (current !== expected)
        throw new APIError(
          action === scheduledAction
            ? 'Live changed after this was scheduled, so nothing was published.'
            : `${action === 'restore' ? 'Live' : 'Preview'} changed in another session. Refresh first.`,
          409,
        )
      if (!chosen) throw new APIError('Choose a saved version.', 400)
      const release = await payload
        .findByID({
          collection: 'site-releases',
          id: chosen,
          depth: 0,
          req,
          select: { label: true },
        })
        .catch(() => null)
      if (!release) throw new APIError('That saved version no longer exists.', 404)
      if (action === 'use-as-preview') {
        await payload.updateGlobal({ slug: 'publication', data: { previewRelease: chosen }, req })
        await audit(
          payload,
          {
            action: 'preview',
            summary: `Made release #${chosen} the site Preview${current ? ` (was #${current})` : ''}`,
            target: { collection: 'site-releases', id: chosen },
          },
          req,
        )
      } else {
        notify = changedPaths(
          await releaseSnapshot(payload, req, state.liveRelease),
          await releaseSnapshot(payload, req, chosen),
        )
        await payload.updateGlobal({
          slug: 'publication',
          data: {
            liveRelease: chosen,
            liveChangedAt: new Date().toISOString(),
            changedBy: user.email,
          },
          req,
        })
        await audit(
          payload,
          {
            action: 'publish',
            summary:
              action === scheduledAction
                ? `Published release #${chosen} to the live site, as scheduled`
                : `Restored Live to release #${chosen}${current ? ` (was #${current})` : ''}`,
            target: { collection: 'site-releases', id: chosen },
          },
          req,
        )
      }
    } else if (action === 'unpublish') {
      if (releaseID(state.liveRelease) !== expected)
        throw new APIError('Live changed in another session. Refresh first.', 409)
      notify = changedPaths(await releaseSnapshot(payload, req, state.liveRelease), null)
      await payload.updateGlobal({
        slug: 'publication',
        data: { liveRelease: null, liveChangedAt: new Date().toISOString(), changedBy: user.email },
        req,
      })
      await audit(
        payload,
        {
          action: 'unpublish',
          summary: `Took the live site offline (release #${expected} was live)`,
          target: { collection: 'site-releases', id: expected ?? undefined },
        },
        req,
      )
    } else throw new APIError('Unknown publication action.', 400)
    // A schedule was made against the Live it would replace; any other change to Live ends it.
    if (['publish', 'restore', 'unpublish'].includes(action))
      await cancelScheduledPublish(payload, req, 'live-changed')
    await payload.db.commitTransaction(await req.transactionID)
  } catch (error) {
    await payload.db.rollbackTransaction(await req.transactionID)
    throw error
  }
  if (['publish', 'restore', 'unpublish', scheduledAction].includes(action)) {
    refreshLivePages(payload.logger)
    // Scheduled sections in the new Live start or stop showing on time (src/lib/schedule-refresh.ts).
    const { scheduleLiveRefreshes } = await import('./schedule-refresh')
    await scheduleLiveRefreshes(payload)
  }
  // Best-effort and after commit: discovery pings never block or undo a publication.
  if (notify.length) await notifyIndexNow(notify.slice(0, 10000), payload.logger)
}
// Cached Live pages (src/app/(site)) are rendered again from the new Live release: everywhere
// on the next request, including at Vercel's CDN. Outside a Next.js request (command-line
// scripts) there is no cache to refresh.
export function refreshLivePages(logger?: { warn: (message: string) => void }): boolean {
  try {
    revalidatePath('/', 'layout')
    return true
  } catch (error) {
    if (process.env.NEXT_RUNTIME) logger?.warn(`Could not refresh Live pages: ${String(error)}`)
    return false
  }
}
// An image or font chosen in a locked brand field (logo, icon, share image, font files) can't be
// changed or deleted until its owner unlocks that field.
export async function protectBrandAsset(
  req: PayloadRequest,
  collection: 'media' | 'fonts',
  id: unknown,
) {
  // Waits for a release being saved, so it never records a file that is being deleted.
  await releaseLock(req)
  for (const slug of ['theme', 'site-settings'] as const) {
    const settings = await req.payload.findGlobal({ slug, depth: 0, req })
    const policies = settings.protection as Record<string, { state: string }> | undefined
    const keys =
      collection === 'fonts'
        ? ['bodyFontFiles', 'headingFontFiles']
        : ['logo', 'inverseLogo', 'siteIcon', 'defaultShareImage']
    for (const key of keys) {
      const value = (settings as unknown as Record<string, unknown>)[key]
      if (
        policies?.[key]?.state === 'locked' &&
        (Array.isArray(value) ? value : [value]).includes(Number(id))
      )
        throw new APIError(
          'This asset is selected by a locked brand field. Ask its owner to unlock that field before changing it.',
          423,
        )
    }
  }
}
