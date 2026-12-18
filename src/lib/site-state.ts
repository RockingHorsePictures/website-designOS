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

// Releases never change, so the comparison is reused until the workspace, Preview or Live does.
let lastState: { key: string; at: number; value: SiteState } | null = null
export async function siteState(payload: Payload): Promise<SiteState> {
  const publication = await payload.findGlobal({ slug: 'publication', depth: 0 })
  const workspaceKey = await fingerprint(payload)
  const key = [
    workspaceKey,
    releaseID(publication.previewRelease),
    releaseID(publication.liveRelease),
    publication.liveChangedAt ?? '',
    publication.changedBy ?? '',
  ].join('#')
  if (lastState?.key === key && Date.now() - lastState.at < maxAge) return lastState.value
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
  }
  lastState = { key, at: Date.now(), value }
  return value
}
