import type { CollectionSlug, PayloadRequest } from 'payload'
import { reservedSlugs, validSlug } from './urls'

// Web addresses (slugs) made from titles: "Café & Bar — Soho" becomes "cafe-bar-soho".
export function slugify(text: string, max = 80) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '')
}

// The first of base, base-2, base-3… that no other record in the collection uses (and, for
// pages, that the application does not own).
export async function uniqueSlug(
  req: PayloadRequest,
  collection: CollectionSlug,
  base: string,
  exceptID?: number | string,
) {
  let stem = validSlug(base) ? base : 'untitled'
  if (collection === 'pages' && reservedSlugs.includes(stem)) stem = `${stem}-page`
  // Both the saved records and their latest drafts, which may use a different address.
  const find = (draft: boolean) =>
    req.payload.find({
      collection,
      where: {
        and: [
          { or: [{ slug: { equals: stem } }, { slug: { like: `${stem}-` } }] },
          ...(exceptID === undefined ? [] : [{ id: { not_equals: exceptID } }]),
        ],
      },
      select: { slug: true } as never,
      depth: 0,
      pagination: false,
      draft,
      overrideAccess: true,
      req,
    })
  const docs = (await Promise.all([find(false), find(true)])).flatMap((result) => result.docs)
  const taken = new Set(docs.map((doc) => (doc as { slug?: string }).slug))
  if (!taken.has(stem)) return stem
  for (let n = 2; ; n++) if (!taken.has(`${stem}-${n}`)) return `${stem}-${n}`
}
