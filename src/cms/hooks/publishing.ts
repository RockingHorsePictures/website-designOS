import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionAfterChangeHook,
  type CollectionAfterDeleteHook,
  type PayloadRequest,
} from 'payload'
import { contentPath, reservedSlugs, type ContentCollection } from '../../lib/urls'
import { pagePaths } from '../../lib/page-paths'
import { workspacePageRows } from '../fields/page-tree'

export const beforePublish: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
  collection,
}) => {
  const merged = { ...originalDoc, ...data }
  // Top-level addresses the application owns; a page under another can use any name.
  if (collection.slug === 'pages' && !merged.parent && reservedSlugs.includes(merged.slug))
    throw new APIError('This URL is reserved by the application.', 400)
  // Saving never stops for content problems: Save to Preview lists them, naming each record.
  if (merged._status === 'published' && req.query?.draft !== true && req.query?.draft !== 'true')
    if (!merged.publishedAt) data.publishedAt = new Date().toISOString()
  return data
}
// Search engines are notified when a release goes Live (see lib/releases.ts), not on workspace
// saves. An address change records a workspace redirect that ships with the next release: a new
// slug, or for pages a new parent, which also moves every page beneath (src/lib/page-paths.ts).
export const afterContentChange: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  collection,
  req,
}) => {
  if (doc._status !== 'published' || previousDoc?._status !== 'published') return doc
  if (!previousDoc?.slug) return doc
  const slug = collection.slug as ContentCollection
  if (slug !== 'pages') {
    if (previousDoc.slug !== doc.slug)
      await recordRedirect(req, contentPath(slug, previousDoc.slug), contentPath(slug, doc.slug))
    return doc
  }
  if (previousDoc.slug === doc.slug && idOf(previousDoc.parent) === idOf(doc.parent)) return doc
  const others = (await workspacePageRows(req)).filter((r) => String(r.id) !== String(doc.id))
  const before = pagePaths([
    ...others,
    { id: doc.id, slug: previousDoc.slug, parent: previousDoc.parent },
  ])
  const after = pagePaths([...others, { id: doc.id, slug: doc.slug, parent: doc.parent }])
  // This page first, then the pages beneath it, which move with it.
  const moved = [...after].filter(([id, path]) => before.get(id) !== path)
  moved.sort(([a], [b]) => (a === String(doc.id) ? -1 : b === String(doc.id) ? 1 : 0))
  for (const [id, path] of moved)
    await recordRedirect(req, contentPath('pages', before.get(id)!), contentPath('pages', path))
  return doc
}
const idOf = (value: unknown) =>
  value == null ? null : String(typeof value === 'object' ? (value as { id: unknown }).id : value)

async function recordRedirect(req: PayloadRequest, from: string, current: string) {
  if (from === current) return
  // The new path is real content again, so a stale redirect away from it must go (rename a, b, a).
  await req.payload.delete({ collection: 'redirects', where: { from: { equals: current } }, req })
  // Collapse chains: anything that pointed at the old path now points straight at the new one.
  await req.payload.update({
    collection: 'redirects',
    where: { to: { equals: from } },
    data: { to: current },
    req,
  })
  const existing = await req.payload.find({
    collection: 'redirects',
    where: { from: { equals: from } },
    limit: 1,
    req,
  })
  if (existing.docs[0])
    await req.payload.update({
      collection: 'redirects',
      id: existing.docs[0].id,
      data: { to: current },
      req,
    })
  else
    await req.payload.create({
      collection: 'redirects',
      data: { from, to: current, reason: 'Published URL changed' },
      req,
    })
}
export const afterContentDelete: CollectionAfterDeleteHook = async ({ doc }) => doc
