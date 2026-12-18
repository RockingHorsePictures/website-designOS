import { contentPath, type ContentCollection } from './urls'

// Nested pages: a page's address is its parent's address plus its own web address
// (/about/team). Slugs stay unique across all pages, so the last part of an address names the
// page. The full path (without the leading slash: `about/team`) is worked out from every page's
// slug and parent, never stored, so moving a page never rewrites its children (which may be
// locked or have drafts of their own): workspace reads fill it in (the `path` field on Pages)
// and releases record it as captured. Pure: used by the CMS, the site, the editor and tests.
export type PageRow = { id: unknown; slug?: unknown; parent?: unknown }

const idOf = (value: unknown) =>
  String(value && typeof value === 'object' ? (value as { id: unknown }).id : value)
// More levels than any site needs; also stops a damaged chain from looping.
export const maxPageDepth = 8

// Every page's path, by ID. A page whose parent is missing (left out of a release), is the home
// page, or would loop back on itself sits at the top level.
export function pagePaths(rows: PageRow[]): Map<string, string> {
  const byID = new Map(rows.map((row) => [idOf(row.id), row]))
  const out = new Map<string, string>()
  // `below`: the pages already waiting on this one, so a loop ends at the top level.
  const walk = (row: PageRow, below: Set<string>): string => {
    const id = idOf(row.id)
    const known = out.get(id)
    if (known !== undefined) return known
    const slug = String(row.slug ?? '')
    const parentID = row.parent == null ? null : idOf(row.parent)
    const parent = parentID && parentID !== id ? byID.get(parentID) : undefined
    const above =
      parent && slug !== 'home' && parent.slug !== 'home' && !below.has(parentID!)
        ? walk(parent, new Set([...below, id]))
        : null
    const path =
      above !== null && above.split('/').length < maxPageDepth ? `${above}/${slug}` : slug
    out.set(id, path)
    return path
  }
  for (const row of rows) walk(row, new Set())
  return out
}

// A record's public address: pages use their full path when it is known (releases made before
// nested pages, and pages read without it, fall back to the slug).
export function docPath(
  collection: ContentCollection,
  doc: { slug?: unknown; path?: unknown },
): string {
  const path = collection === 'pages' && typeof doc.path === 'string' && doc.path ? doc.path : null
  return contentPath(collection, path ?? String(doc.slug ?? ''))
}

// The pages above one, nearest last, from its path (`about/team/leadership` → about, team).
export const ancestorSlugs = (path: string) => path.split('/').filter(Boolean).slice(0, -1)
