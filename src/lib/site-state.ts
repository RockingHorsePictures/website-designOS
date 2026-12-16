import { createLocalReq, type CollectionSlug, type Payload } from 'payload'
import { readReleaseSnapshot } from './release-format'
import {
  captureWorkspace,
  releaseCollections,
  releaseGlobals,
  releaseID,
  type Snapshot,
} from './releases'
import { compareSnapshots, type RecordChange } from './site-changes'
import { contentCollections, contentPath, type ContentCollection } from './urls'
import { defaultLocale, localePath, splitLocale } from './locales'

// Where the site stands on its one path, Edits → Preview → Live: what was saved since the Preview,
// and what the Preview has that Live doesn't. Shown by the admin's status bar and Overview.
export type ReleaseInfo = { id: number; at: string | null; by: string | null }
export type SiteState = {
  // edits: saved edits aren't in Preview yet. preview: Preview has changes Live doesn't.
  // live: Live shows everything saved. empty: there is nothing to show yet.
  state: 'edits' | 'preview' | 'live' | 'empty'
  edits: RecordChange[]
  unreleased: RecordChange[]
  preview: ReleaseInfo | null
  live: ReleaseInfo | null
  // Records whose workspace version differs from Live ("collection:id"): new or changed.
  sinceLive: { key: string; kind: 'added' | 'changed' }[]
}

const drafts = new Set(['pages', 'posts', 'case-studies', 'services'])
// Capturing the workspace reads every record, so it is reused until something is saved, deleted or
// reordered (each collection's newest change and count, and each global's), and for at most a
// minute: changes made outside Payload (a database restore, a data migration) leave no such mark.
const maxAge = 60_000
async function fingerprint(payload: Payload) {
  const parts = await Promise.all([
    ...releaseCollections.map(async (collection) => {
      const found = await payload.find({
        collection: collection as CollectionSlug,
        limit: 1,
        sort: '-updatedAt',
        depth: 0,
        draft: drafts.has(collection),
      })
      return `${collection}:${found.totalDocs}:${String((found.docs[0] as { updatedAt?: string } | undefined)?.updatedAt ?? '')}`
    }),
    ...releaseGlobals.map(async (slug) => {
      const value = await payload.findGlobal({ slug, depth: 0 })
      return `${slug}:${String((value as { updatedAt?: string }).updatedAt ?? '')}`
    }),
  ])
  return parts.join('|')
}
let cached: { key: string; at: number; workspace: Snapshot } | null = null
export async function workspaceSnapshot(payload: Payload, key?: string) {
  key ??= await fingerprint(payload)
  if (cached?.key === key && Date.now() - cached.at < maxAge) return cached.workspace
  const req = await createLocalReq({}, payload)
  const workspace = await captureWorkspace(payload, req)
  cached = { key, at: Date.now(), workspace }
  return workspace
}

async function release(payload: Payload, value: unknown) {
  const id = releaseID(value)
  if (!id) return null
  const doc = await payload.findByID({ collection: 'site-releases', id, depth: 0 })
  return { doc, snapshot: readReleaseSnapshot(doc) }
}

// Admin labels for changed fields, from the collection's or global's own configuration.
function labelled(payload: Payload, changes: RecordChange[]) {
  const labels = (fields: unknown[]) =>
    new Map(
      (fields as { name?: string; label?: unknown }[])
        .filter((f) => f.name)
        .map((f) => [f.name!, typeof f.label === 'string' ? f.label : undefined]),
    )
  for (const change of changes) {
    const config =
      change.area === 'collection'
        ? payload.collections[change.slug as CollectionSlug]?.config
        : payload.config.globals.find((g) => g.slug === change.slug)
    if (!config) continue
    const names = labels(config.flattenedFields)
    const singular =
      'labels' in config && typeof config.labels?.singular === 'string'
        ? config.labels.singular
        : undefined
    change.type = change.area === 'global' ? 'Setting' : (singular ?? change.slug)
    change.title =
      change.area === 'global'
        ? 'label' in config && typeof config.label === 'string'
          ? config.label
          : change.title
        : change.title || change.slug
    for (const field of change.fields)
      field.label = field.label ?? names.get(field.field) ?? field.field
  }
  return changes
}

type Loaded = {
  value: SiteState
  workspace: Snapshot
  preview: Snapshot | null
  live: Snapshot | null
}
// Releases never change, so the comparison is reused until the workspace, Preview or Live does.
let lastState: { key: string; at: number; loaded: Loaded } | null = null
export async function siteState(payload: Payload): Promise<SiteState> {
  return (await load(payload)).value
}
async function load(payload: Payload): Promise<Loaded> {
  const publication = await payload.findGlobal({ slug: 'publication', depth: 0 })
  const workspaceKey = await fingerprint(payload)
  const key = [
    workspaceKey,
    releaseID(publication.previewRelease),
    releaseID(publication.liveRelease),
    publication.liveChangedAt ?? '',
    publication.changedBy ?? '',
  ].join('#')
  if (lastState?.key === key && Date.now() - lastState.at < maxAge) return lastState.loaded
  const [workspace, preview, live] = await Promise.all([
    workspaceSnapshot(payload, workspaceKey),
    release(payload, publication.previewRelease),
    release(payload, publication.liveRelease),
  ])
  const edits = labelled(payload, compareSnapshots(preview?.snapshot ?? null, workspace))
  const unreleased = preview
    ? labelled(payload, compareSnapshots(live?.snapshot ?? null, preview.snapshot))
    : []
  const info = (
    found: Awaited<ReturnType<typeof release>>,
    at?: string | null,
    by?: string | null,
  ) =>
    found
      ? {
          id: Number(found.doc.id),
          at: at ?? (found.doc.createdAt as string | undefined) ?? null,
          by: by ?? (found.doc.createdBy as string | undefined) ?? null,
        }
      : null
  const value: SiteState = {
    state: edits.length
      ? 'edits'
      : preview && (unreleased.length || !live)
        ? 'preview'
        : live
          ? 'live'
          : 'empty',
    edits,
    unreleased,
    preview: info(preview),
    live: info(live, publication.liveChangedAt ?? null, publication.changedBy ?? null),
    sinceLive: compareSnapshots(live?.snapshot ?? null, workspace)
      .filter((change) => change.area === 'collection' && change.kind !== 'removed')
      .map((change) => ({
        key: `${change.slug}:${change.id}`,
        kind: change.kind as 'added' | 'changed',
      })),
  }
  const loaded = {
    value,
    workspace,
    preview: preview?.snapshot ?? null,
    live: live?.snapshot ?? null,
  }
  lastState = { key, at: Date.now(), loaded }
  return loaded
}

// One language's records in a snapshot: the main language is the top level.
function body(snapshot: Snapshot | null, locale: string) {
  if (!snapshot) return null
  return locale === (snapshot.locale || defaultLocale)
    ? snapshot
    : (snapshot.translations?.[locale] ?? snapshot)
}
type Doc = Record<string, unknown>
const docIn = (snapshot: Snapshot | null, locale: string, collection: string, id: string) =>
  (body(snapshot, locale)?.collections as Record<string, Doc[]> | undefined)?.[collection]?.find(
    (doc) => String(doc.id) === id,
  )

// Where one page, post, case study or service is in Preview and on Live (null when it isn't), and
// whether it changed since. Addresses come from each version, so a renamed page opens correctly.
export async function recordState(
  payload: Payload,
  collection: ContentCollection,
  id: string,
  locale: string,
) {
  const { value, preview, live } = await load(payload)
  const path = (doc: Doc | undefined) =>
    doc ? localePath(contentPath(collection, String(doc.slug)), locale) : null
  const key = `${collection}:${id}`
  return {
    preview: path(docIn(preview, locale, collection, id)),
    live: path(docIn(live, locale, collection, id)),
    sinceLive: value.sinceLive.find((entry) => entry.key === key)?.kind ?? null,
    sincePreview: value.edits.some((c) => c.area === 'collection' && `${c.slug}:${c.id}` === key),
  }
}

// The record a public address shows (/about, /fr/services/x, /preview/blog/y), looked up in the
// version that address serves: Live, Preview or the workspace.
export async function recordForPath(payload: Payload, address: string) {
  return findByAddress(await load(payload), address)
}
export function findByAddress(
  versions: { workspace: Snapshot | null; preview: Snapshot | null; live: Snapshot | null },
  address: string,
) {
  const channel = /^\/workspace-preview(\/|$)/.test(address)
    ? 'workspace'
    : /^\/preview(\/|$)/.test(address)
      ? 'preview'
      : 'live'
  const rest =
    channel === 'live' ? address : address.replace(/^\/(workspace-preview|preview)/, '') || '/'
  const [locale, path] = splitLocale(rest)
  const docs = body(versions[channel], locale)?.collections as Record<string, Doc[]> | undefined
  for (const collection of contentCollections)
    for (const doc of docs?.[collection] ?? [])
      if (contentPath(collection, String(doc.slug)) === path)
        return { collection, id: String(doc.id), locale, title: String(doc.title ?? '') }
  return null
}
