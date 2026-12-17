import type { Media } from '@/payload-types'
import { siteCMS } from '@/lib/site'
import { contentCollections } from '@/lib/urls'
import { docPath } from '@/lib/page-paths'
import { idOf, isContent, key, references, type LexicalNode } from '@/lib/rich-text'

// What a piece of rich text points at, read from the release being shown (Live, Preview or the
// signed-in workspace): its images, and the address and title of each piece of content it links
// to. Releases store related documents by ID, so these are looked up; content that isn't
// published has no address, and links to it render as plain text rather than broken links.
// Shared by the page renderer (SiteRichText) and the RSS feed.
const numeric = (ids: Iterable<string>) =>
  [...ids].map((id) => (/^\d+$/.test(id) ? Number(id) : id))

export async function richTextTargets(root: unknown) {
  const { media, targets } = references(root as LexicalNode)
  const payload = await siteCMS()
  const images = new Map<string, Media>()
  if (media.size)
    for (const doc of (
      await payload.find({
        collection: 'media',
        where: { id: { in: numeric(media) } },
        limit: media.size,
        depth: 0,
      })
    ).docs)
      images.set(String(doc.id), doc as Media)
  const paths = new Map<string, { path: string; title: string }>()
  for (const collection of contentCollections) {
    const ids = [...targets.values()].filter((t) => t.collection === collection).map((t) => t.id)
    if (!ids.length) continue
    for (const doc of (
      await payload.find({
        collection,
        where: { id: { in: numeric(ids) } },
        limit: ids.length,
        depth: 0,
      })
    ).docs as { id: unknown; slug?: string; path?: string; title?: string; name?: string }[])
      if (doc.slug)
        paths.set(key(collection, doc.id), {
          path: docPath(collection, doc),
          title: doc.title || doc.name || doc.slug,
        })
  }
  return {
    image: (value: unknown) => images.get(String(idOf(value))),
    target: (collection: unknown, value: unknown) =>
      isContent(collection) ? paths.get(key(collection, idOf(value))) : undefined,
  }
}
