import {
  RichText,
  type JSXConverterArgs,
  type JSXConvertersFunction,
} from '@payloadcms/richtext-lexical/react'
import type {
  SerializedEditorState,
  SerializedLexicalNode,
} from '@payloadcms/richtext-lexical/lexical'
import type { Media } from '@/payload-types'
import { SiteLink as Link } from '@/components/site/SiteLink'
import { siteCMS, siteText } from '@/lib/site'
import { contentCollections, contentPath, imageSrc, safeLink } from '@/lib/urls'
import { ContentImage } from './ContentImage'
import { idOf, isContent, key, references, type LexicalNode } from '@/lib/rich-text'

// Rich text read from the release being shown (Live, Preview or the signed-in workspace), so
// images and links to other content resolve the way the rest of the page does. Releases store
// related documents by ID: the converters below look them up instead of rendering nothing, and
// a link to content that isn't published renders as plain text rather than a broken link.
type NodesToJSX = JSXConverterArgs['nodesToJSX']
const numeric = (ids: Iterable<string>) =>
  [...ids].map((id) => (/^\d+$/.test(id) ? Number(id) : id))

export async function SiteRichText({ data }: { data?: SerializedEditorState | null }) {
  if (!data?.root) return null
  const { media, targets } = references(data.root as unknown as LexicalNode)
  const payload = await siteCMS()
  const { t } = await siteText()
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
    ).docs as { id: unknown; slug?: string; title?: string; name?: string }[])
      if (doc.slug)
        paths.set(key(collection, doc.id), {
          path: contentPath(collection, doc.slug),
          title: doc.title || doc.name || doc.slug,
        })
  }
  const target = (collection: unknown, value: unknown) =>
    isContent(collection) ? paths.get(key(collection, idOf(value))) : undefined
  const converters: JSXConvertersFunction = ({ defaultConverters }) => {
    const link = (node: { children: SerializedLexicalNode[] }, nodesToJSX: NodesToJSX) => {
      const { fields } = node as unknown as LexicalNode
      const children = nodesToJSX({ nodes: node.children })
      const href =
        fields?.linkType === 'internal'
          ? target(fields.doc?.relationTo, fields.doc?.value)?.path
          : fields?.url && safeLink(fields.url)
            ? fields.url
            : undefined
      if (!href) return <>{children}</>
      const tab = fields?.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {}
      return href.startsWith('/') ? (
        <Link href={href} {...tab}>
          {children}
        </Link>
      ) : (
        <a href={href} {...tab}>
          {children}
        </a>
      )
    }
    return {
      ...defaultConverters,
      link: ({ node, nodesToJSX }) => link(node, nodesToJSX),
      autolink: ({ node, nodesToJSX }) => link(node, nodesToJSX),
      upload: ({ node }) => {
        const { value, fields } = node as unknown as LexicalNode
        const image = images.get(String(idOf(value)))
        if (!image?.url) return null
        if (!image.mimeType?.startsWith('image/'))
          return (
            <p>
              <a href={imageSrc(image.url)}>{image.filename || t('download')}</a>
            </p>
          )
        return <ContentImage asset={{ image, altOverride: fields?.alt || null }} />
      },
      relationship: ({ node }) => {
        const { relationTo, value } = node as unknown as LexicalNode
        const found = target(relationTo, value)
        return found ? (
          <p>
            <Link href={found.path}>{found.title}</Link>
          </p>
        ) : null
      },
    }
  }
  return <RichText data={data} converters={converters} />
}
