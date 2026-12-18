import { siteCMS, siteLocales, siteView } from '@/lib/site'
import type { SitemapEntry } from '@/lib/sitemap-xml'
import { absoluteURL, contentCollections } from '@/lib/urls'
import { indexable } from '@/lib/search/metadata'
import { localePath } from '@/lib/locales'
import { docPath } from '@/lib/page-paths'
import { pageImages } from '@/lib/search/page-images'
const idOf = (value: unknown) =>
  value && typeof value === 'object' ? (value as { id: unknown }).id : value

// Every indexable page of the Live release, once per published language, with hreflang
// alternates so search engines connect the translations. Served by /sitemap.xml and, for large
// sites, /sitemap/<n>.xml (src/lib/sitemap-xml.ts). Empty outside production Live.
export async function sitemapEntries(): Promise<SitemapEntry[]> {
  if (process.env.SITE_ENV !== 'production' || (await siteView()) !== 'live') return []
  const payload = await siteCMS()
  const locales = await siteLocales()
  const entries: { path: string; lastModified?: string; images?: number[] }[] = []
  let posts: { categories?: unknown[] | null }[] = []
  for (const collection of contentCollections) {
    const { docs } = await payload.find({
      collection,
      overrideAccess: false,
      draft: false,
      limit: 10000,
      depth: 0,
    })
    const visible = docs.filter((doc) => indexable(doc, docPath(collection, doc)))
    if (collection === 'posts') posts = visible as typeof posts
    for (const doc of visible)
      entries.push({
        path: docPath(collection, doc),
        lastModified: doc.updatedAt,
        images: pageImages(doc as unknown as Record<string, unknown>),
      })
    if (collection === 'services' && visible.length) entries.push({ path: '/services' })
    if (collection === 'case-studies' && visible.length) entries.push({ path: '/case-studies' })
    if (collection === 'posts' && visible.length) {
      entries.push({ path: '/blog' })
      const { docs: categories } = await payload.find({
        collection: 'categories',
        overrideAccess: false,
        limit: 500,
        depth: 0,
      })
      // Only categories with posts: an empty one is hidden from search engines (Blog.tsx).
      for (const c of categories)
        if (posts.some((p) => p.categories?.some((id) => idOf(id) === c.id)))
          entries.push({ path: `/blog/category/${c.slug}` })
    }
  }
  // The team page and each person's page, as their pages allow (src/public-site/pages.tsx).
  const { docs: people } = await payload.find({
    collection: 'team-members',
    overrideAccess: false,
    limit: 1000,
    depth: 0,
  })
  const shown = people.filter((p) => p.active !== false)
  if (shown.length) entries.push({ path: '/team' })
  for (const p of shown)
    if (p.slug && !p.demo) {
      const portrait = idOf(p.portrait?.image)
      entries.push({
        path: `/team/${p.slug}`,
        lastModified: p.updatedAt,
        images: typeof portrait === 'number' ? [portrait] : [],
      })
    }
  // Image addresses, looked up once for the whole sitemap.
  const ids = [...new Set(entries.flatMap((e) => e.images ?? []))]
  const imageURL = new Map<number, string>()
  for (let i = 0; i < ids.length; i += 500) {
    const { docs } = await payload.find({
      collection: 'media',
      where: { id: { in: ids.slice(i, i + 500) } },
      limit: 500,
      depth: 0,
      overrideAccess: false,
    })
    for (const m of docs) if (m.url) imageURL.set(m.id, absoluteURL(m.url))
  }
  return entries.flatMap((entry) =>
    locales.map((locale) => ({
      url: absoluteURL(localePath(entry.path, locale)),
      ...(entry.lastModified ? { lastModified: entry.lastModified } : {}),
      ...(entry.images?.some((id) => imageURL.has(id))
        ? { images: entry.images.flatMap((id) => imageURL.get(id) ?? []) }
        : {}),
      ...(locales.length > 1
        ? {
            languages: Object.fromEntries(
              locales.map((l) => [l, absoluteURL(localePath(entry.path, l))]),
            ),
          }
        : {}),
    })),
  )
}
