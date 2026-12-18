import type { Payload } from 'payload'
import { releaseID, type Snapshot, type SnapshotBody } from './releases'
import { readReleaseSnapshot } from './release-format'
import { blobFileURL, blobStore, objectFolder } from '../cms/storage/exists'

// Published releases are immutable: a release ID always names the same content. So each server
// process reads, upcasts and prepares a release once and keeps it, instead of fetching and parsing
// the whole snapshot (up to 8 MB, every language) on every request. Only the small Live/Preview
// pointer is read per request, so publishing takes effect on the next request everywhere.

export type Channel = 'live' | 'preview'

// Live, Preview and the one before: enough for publishing and Undo without re-reading.
const keep = 3

export type PreparedRelease = {
  id: number
  // The release as stored (upcast to this code's format), with storage folders for file serving.
  snapshot: Snapshot
  // What pages receive: no storage folders, and file addresses pinned to this release
  // (releaseFiles).
  public: Snapshot
}

// Least recently used first. Promises, so concurrent requests share one read.
const releases = new Map<number, Promise<PreparedRelease | null>>()

export async function preparedRelease(
  payload: Pick<Payload, 'findByID'>,
  id: number,
): Promise<PreparedRelease | null> {
  const cached = releases.get(id)
  if (cached) {
    releases.delete(id)
    releases.set(id, cached)
    return cached
  }
  const loading = payload
    .findByID({ collection: 'site-releases', id, depth: 0 })
    .then((release) => {
      // Never throws: an unreadable release shows no published content rather than an error page.
      const snapshot = readReleaseSnapshot(release)
      return snapshot
        ? {
            id,
            snapshot: deepFreeze(snapshot),
            public: deepFreeze(releaseFiles(snapshot, id)),
          }
        : null
    })
  releases.set(id, loading)
  // A failed read (database unavailable, release deleted) is not kept, so the next request retries.
  loading.catch(() => {
    if (releases.get(id) === loading) releases.delete(id)
  })
  while (releases.size > keep) releases.delete(releases.keys().next().value!)
  return loading
}

// The last pointer each channel read successfully in this process, so that when the database is
// unavailable visitors still get the last good release this process holds.
const lastPointer: Partial<Record<Channel, number | null>> = {}
let warned = 0

export async function channelRelease(
  payload: Pick<Payload, 'findGlobal' | 'findByID'>,
  channel: Channel,
): Promise<PreparedRelease | null> {
  let id: number | null
  try {
    const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
    id = releaseID(channel === 'preview' ? state.previewRelease : state.liveRelease)
    lastPointer[channel] = id
  } catch (error) {
    const last = lastPointer[channel]
    if (!last || !releases.has(last)) throw error
    // At most one log line a minute while the database is down.
    if (Date.now() - warned > 60_000) {
      warned = Date.now()
      console.error(
        `[designos] Database unavailable; serving the last good ${channel} release (#${last}).`,
        error,
      )
    }
    id = last
  }
  return id ? preparedRelease(payload, id) : null
}

// Lookups by ID within one language's content, built once per body and kept with it.
const indexes = new WeakMap<SnapshotBody, Map<string, Map<unknown, Record<string, unknown>>>>()

export function findInRelease(
  body: SnapshotBody,
  collection: string,
  id: unknown,
): Record<string, unknown> | undefined {
  let byCollection = indexes.get(body)
  if (!byCollection) indexes.set(body, (byCollection = new Map()))
  let byId = byCollection.get(collection)
  if (!byId) {
    byId = new Map()
    for (const doc of body.collections[collection as keyof SnapshotBody['collections']] || [])
      if (!byId.has(doc.id)) byId.set(doc.id, doc)
    byCollection.set(collection, byId)
  }
  return byId.get(id)
}

// The files a release shows, as pages receive them. Released uploads keep their storage folder
// (`_objectKey`) so their files can be served, but it never reaches the browser: each address
// instead names the file that this release holds, so it cannot change when the workspace replaces
// or re-crops the file (both keep the file's name; on hosted sites the new files go to a new
// folder). Without `blobBase`, addresses go through /api/release-files/<release>/…, which serves
// the file from the folder that release records and only to visitors who may see that release
// (releaseFileResponse in src/lib/release-assets.ts). With it (Live on a hosted site), images point
// straight at the release's files in Blob, served from its CDN. Fonts always use the site's own
// route: browsers fetch fonts from another origin only with CORS headers, which Blob does not
// promise, and the route's Live responses are cached at the CDN too.
export function releaseFiles(
  snapshot: Snapshot,
  release: number,
  blobBase: string | null = null,
): Snapshot {
  const pin = (collection: 'media' | 'fonts') => (doc: Record<string, unknown>) => {
    const folder = objectFolder(doc)
    const address = (name: string) =>
      blobBase && collection === 'media'
        ? blobFileURL(blobBase, folder, name)
        : `/api/release-files/${release}/${collection}/${encodeURIComponent(name)}`
    const copy: Record<string, unknown> = { ...doc }
    delete copy._objectKey
    if (typeof doc.filename === 'string' && doc.filename) copy.url = address(doc.filename)
    if (doc.sizes && typeof doc.sizes === 'object')
      copy.sizes = Object.fromEntries(
        Object.entries(doc.sizes as Record<string, unknown>).map(([name, size]) => {
          const file = size as { filename?: unknown } | null
          return [
            name,
            file && typeof file.filename === 'string' && file.filename
              ? { ...file, url: address(file.filename) }
              : size,
          ]
        }),
      )
    return copy
  }
  const strip = <T extends SnapshotBody | undefined>(body: T): T =>
    body && {
      ...body,
      collections: {
        ...body.collections,
        media: (body.collections.media || []).map(pin('media')),
        fonts: (body.collections.fonts || []).map(pin('fonts')),
      },
    }
  return {
    ...snapshot,
    ...strip(snapshot),
    ...(snapshot.translations && {
      translations: Object.fromEntries(
        Object.entries(snapshot.translations).map(([locale, body]) => [locale, strip(body)]),
      ),
    }),
  }
}

// Live's files on a hosted site: straight from Blob (made once per release, when first asked).
const direct = new WeakMap<PreparedRelease, Snapshot>()
export function liveFiles(release: PreparedRelease): Snapshot {
  const store = blobStore()
  if (!store) return release.public
  let snapshot = direct.get(release)
  if (!snapshot)
    direct.set(
      release,
      (snapshot = deepFreeze(releaseFiles(release.snapshot, release.id, store.baseURL))),
    )
  return snapshot
}

// Cached releases are shared by every request, so nothing may change them in place.
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key])
  }
  return value
}

// For tests.
export function clearReleaseCache() {
  releases.clear()
  for (const channel of Object.keys(lastPointer)) delete lastPointer[channel as Channel]
}
