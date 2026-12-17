import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { Field, Payload } from 'payload'

type AssetCollection = 'media' | 'fonts'
const idOf = (v: unknown) =>
  typeof v === 'number' ? v : v && typeof v === 'object' && 'id' in v ? Number(v.id) : null

// Media and font IDs that released content actually uses: upload/relationship fields, section
// media references inside compositions, and uploads embedded in rich text.
export function collectAssets(
  value: unknown,
  fields: Field[],
  found: Record<AssetCollection, Set<number>>,
) {
  if (!value || typeof value !== 'object') return
  const doc = value as Record<string, unknown>
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) collectAssets(doc, tab.fields, found)
      continue
    }
    if (!('name' in field) || !field.name) {
      if ('fields' in field) collectAssets(doc, field.fields, found)
      continue
    }
    const v = doc[field.name]
    if (v === undefined || v === null) continue
    if (
      (field.type === 'upload' || field.type === 'relationship') &&
      (field.relationTo === 'media' || field.relationTo === 'fonts')
    )
      for (const item of Array.isArray(v) ? v : [v]) {
        const id = idOf(item)
        if (id) found[field.relationTo].add(id)
      }
    else if (field.type === 'json' || field.type === 'richText') scanJSON(v, found)
    else if ('fields' in field)
      for (const row of Array.isArray(v) ? v : [v]) collectAssets(row, field.fields, found)
  }
}
function scanJSON(value: unknown, found: Record<AssetCollection, Set<number>>) {
  if (Array.isArray(value)) value.forEach((v) => scanJSON(v, found))
  else if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>
    // Section media reference: { image, alt, decorative, phoneImage? }
    if ('image' in v && 'decorative' in v)
      for (const image of [v.image, v.phoneImage])
        if (typeof image === 'number') found.media.add(image)
    // Lexical upload node: { type: 'upload', relationTo: 'media', value }
    if (v.relationTo === 'media' && v.value !== undefined) {
      const id = idOf(v.value)
      if (id) found.media.add(id)
    }
    Object.values(v).forEach((item) => scanJSON(item, found))
  }
}

// IDs of files anonymous visitors may fetch: those in the current Live release, and in the
// Preview release when the visitor may see Preview (src/lib/preview-access.ts). Cached per
// publication state, so image requests do not re-read the release snapshots.
const cache = new Map<string, number[]>()
export async function publicAssetIDs(
  payload: Payload,
  collection: AssetCollection,
  withPreview = true,
) {
  const db = (payload.db as unknown as PostgresAdapter).drizzle
  const state = (
    await db.execute(sql`SELECT live_release_id, preview_release_id FROM publication LIMIT 1`)
  ).rows[0] as { live_release_id: number | null; preview_release_id: number | null } | undefined
  const preview = withPreview ? state?.preview_release_id : null
  const key = `${collection}:${state?.live_release_id}:${preview}`
  const hit = cache.get(key)
  if (hit) return hit
  const { rows } = await db.execute(sql`
    SELECT DISTINCT (item->>'id')::int AS id
    FROM publication p
    JOIN site_releases r ON r.id = p.live_release_id OR (${withPreview} AND r.id = p.preview_release_id)
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.snapshot -> 'collections' -> ${collection}, '[]'::jsonb)) AS item`)
  const ids = (rows as { id: number }[]).map((r) => r.id)
  if (cache.size > 20) cache.clear()
  cache.set(key, ids)
  return ids
}

// Every stored filename (original and sizes) of the records released in a set of snapshots.
const releasedNames = (collection: AssetCollection, releases: ReturnType<typeof sql>) => sql`
  SELECT DISTINCT names.f AS filename
  FROM site_releases r
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.snapshot -> 'collections' -> ${collection}, '[]'::jsonb)) AS item
  CROSS JOIN LATERAL (
    SELECT item ->> 'filename' AS f
    UNION ALL
    SELECT s.value ->> 'filename'
    FROM jsonb_each(CASE WHEN jsonb_typeof(item -> 'sizes') = 'object' THEN item -> 'sizes' ELSE '{}'::jsonb END) AS s
  ) AS names
  WHERE names.f IS NOT NULL AND ${releases}`

// Filenames visitors may load: those in the current Live release, and Preview's when the visitor
// may see Preview. A replaced image's old file stays loadable for as long as a current release
// shows it.
const nameCache = new Map<string, Set<string>>()
export async function publicAssetFilenames(
  payload: Payload,
  collection: AssetCollection,
  withPreview = true,
) {
  const db = (payload.db as unknown as PostgresAdapter).drizzle
  const state = (
    await db.execute(sql`SELECT live_release_id, preview_release_id FROM publication LIMIT 1`)
  ).rows[0] as { live_release_id: number | null; preview_release_id: number | null } | undefined
  const preview = withPreview ? state?.preview_release_id : null
  const key = `${collection}:${state?.live_release_id}:${preview}`
  const hit = nameCache.get(key)
  if (hit) return hit
  const ids = [state?.live_release_id, preview].filter((id): id is number => typeof id === 'number')
  const names = new Set<string>()
  if (ids.length) {
    const { rows } = await db.execute(
      releasedNames(
        collection,
        sql`r.id IN (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      ),
    )
    for (const row of rows as { filename: string }[]) names.add(row.filename)
  }
  if (nameCache.size > 20) nameCache.clear()
  nameCache.set(key, names)
  return names
}

// The folder (see objectFolder) holding a stored file: its record's, or for a file only releases
// still show (its record was deleted or given a new file), the folder the newest such release
// recorded. Filenames are never reused while a release shows them, so the answer is unique.
export async function storedFolder(
  payload: Payload,
  collection: AssetCollection,
  filename: string,
): Promise<string> {
  const { objectFolder } = await import('../cms/storage/exists')
  const upload = payload.collections[collection].config.upload
  const sizes = typeof upload === 'object' ? upload.imageSizes || [] : []
  const doc = (await payload.db.findOne({
    collection,
    where: {
      or: [
        { filename: { equals: filename } },
        ...sizes.map((size) => ({ [`sizes.${size.name}.filename`]: { equals: filename } })),
      ],
    },
  })) as Record<string, unknown> | null
  if (doc) return objectFolder(doc)
  const db = (payload.db as unknown as PostgresAdapter).drizzle
  const { rows } = await db.execute(sql`
    SELECT item ->> 'prefix' AS prefix, item ->> '_objectKey' AS key
    FROM site_releases r
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.snapshot -> 'collections' -> ${collection}, '[]'::jsonb)) AS item
    WHERE item ->> 'filename' = ${filename}
      OR (jsonb_typeof(item -> 'sizes') = 'object' AND EXISTS (
        SELECT 1 FROM jsonb_each(item -> 'sizes') AS s WHERE s.value ->> 'filename' = ${filename}))
    ORDER BY r.id DESC
    LIMIT 1`)
  const row = rows[0] as { prefix: string | null; key: string | null } | undefined
  return row ? objectFolder({ prefix: row.prefix, _objectKey: row.key }) : ''
}

// Whether any release (current or past) still uses a stored file, so it must not be deleted.
export async function fileInAnyRelease(
  payload: Payload,
  collection: AssetCollection,
  filename: string,
) {
  const db = (payload.db as unknown as PostgresAdapter).drizzle
  const { rows } = await db.execute(
    sql`SELECT 1 FROM (${releasedNames(collection, sql`true`)}) AS released WHERE filename = ${filename} LIMIT 1`,
  )
  return rows.length > 0
}

// A file as a given release holds it, for addresses pinned to that release (releaseFiles in
// src/lib/release-cache.ts): where it is stored and what it is. Null when the release does not show
// the file or the request may not see the release: Live for everyone, Preview for people who may
// see Preview, and any release for signed-in staff (release history).
export async function releaseFile(
  payload: Payload,
  request: { user?: unknown; headers?: Headers },
  collection: AssetCollection,
  filename: string,
  release: number,
): Promise<{ folder: string; mimeType: string; live: boolean } | null> {
  const { objectFolder } = await import('../cms/storage/exists')
  const { preparedRelease } = await import('./release-cache')
  const db = (payload.db as unknown as PostgresAdapter).drizzle
  const state = (
    await db.execute(sql`SELECT live_release_id, preview_release_id FROM publication LIMIT 1`)
  ).rows[0] as { live_release_id: number | null; preview_release_id: number | null } | undefined
  const live = release === state?.live_release_id
  if (!request.user && !live) {
    const { previewOpen } = await import('./preview-access')
    const preview =
      release === state?.preview_release_id &&
      (await previewOpen(payload, request.headers?.get('cookie')))
    if (!preview) return null
  }
  const snapshot = (await preparedRelease(payload, release))?.snapshot
  if (!snapshot) return null
  type Stored = { filename?: unknown; mimeType?: unknown }
  for (const body of [snapshot, ...Object.values(snapshot.translations || {})])
    for (const doc of (body?.collections[collection] || []) as (Record<string, unknown> &
      Stored)[]) {
      const file = [doc, ...Object.values((doc.sizes as Record<string, Stored | null>) || {})].find(
        (stored) => stored?.filename === filename,
      )
      if (file)
        return {
          folder: objectFolder(doc),
          mimeType: typeof file.mimeType === 'string' ? file.mimeType : 'application/octet-stream',
          live,
        }
    }
  return null
}

// Serves a file as a release holds it (/api/release-files/<release>/<collection>/<filename>).
// Live's files may be kept for good: the address always names the same file.
export async function releaseFileResponse(
  payload: Payload,
  request: { user?: unknown; headers?: Headers },
  release: number,
  collection: string,
  filename: string,
): Promise<Response> {
  const missing = () => new Response('Not found', { status: 404 })
  if ((collection !== 'media' && collection !== 'fonts') || !Number.isSafeInteger(release))
    return missing()
  const file = await releaseFile(payload, request, collection, filename, release)
  if (!file) return missing()
  const { readStoredFileIn } = await import('../cms/storage/exists')
  const data = await readStoredFileIn(payload, collection, file.folder, filename).catch(() => null)
  if (!data) return missing()
  return new Response(new Uint8Array(data), {
    headers: {
      'Content-Type': file.mimeType,
      'Content-Length': String(data.length),
      // Live's files may be cached by browsers and the CDN for good; others stay private.
      'Cache-Control': file.live
        ? 'public, max-age=31536000, s-maxage=31536000, immutable'
        : 'private, no-store',
    },
  })
}
