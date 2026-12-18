import {
  RichText,
  type JSXConverterArgs,
  type JSXConvertersFunction,
} from '@payloadcms/richtext-lexical/react'
import type {
  SerializedEditorState,
  SerializedLexicalNode,
} from '@payloadcms/richtext-lexical/lexical'
import { SiteLink as Link } from '@/components/site/SiteLink'
import { siteText } from '@/lib/site'
import { richTextTargets } from '@/lib/rich-text-targets'
import { imageSrc, safeLink } from '@/lib/urls'
import { ContentImage } from './ContentImage'
import type { LexicalNode } from '@/lib/rich-text'

// Rich text read from the release being shown, with images and links to other content resolved
// (src/lib/rich-text-targets.ts).
type NodesToJSX = JSXConverterArgs['nodesToJSX']

export async function SiteRichText({ data }: { data?: SerializedEditorState | null }) {
  if (!data?.root) return null
  const { image: imageOf, target } = await richTextTargets(data.root)
  const { t } = await siteText()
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
        const image = imageOf(value)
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
