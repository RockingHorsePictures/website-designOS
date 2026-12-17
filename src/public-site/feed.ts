import { convertLexicalToHTML, defaultHTMLConverters } from '@payloadcms/richtext-lexical/html'
import type { HTMLConverters } from '@payloadcms/richtext-lexical/html'
import type {
  SerializedEditorState,
  SerializedLexicalNode,
} from '@payloadcms/richtext-lexical/lexical'
import { enterSite, siteCMS, siteSnapshot, siteLocale, siteView } from '@/lib/site'
import { absoluteURL, imageSrc, safeLink } from '@/lib/urls'
import { localePath } from '@/lib/locales'
import { indexable } from '@/lib/search/metadata'
import { richTextTargets } from '@/lib/rich-text-targets'
import type { LexicalNode } from '@/lib/rich-text'
import { blogPosts, loadPosts } from '@/components/site/Blog'
import { byNewest, postDate as dateOf } from '@/lib/blog'
import type { Media, Post } from '@/payload-types'

const xml = (value: unknown) =>
  String(value ?? '').replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!,
  )
const FEED_SIZE = 30
type LinkArgs = {
  node: { children: SerializedLexicalNode[] }
  nodesToHTML: (args: { nodes: SerializedLexicalNode[] }) => string[]
}

// A post's body as HTML for feed readers: the same release, links and images as the page, with
// every address absolute (readers show it away from the site). Text is escaped by Payload's
// converters and every attribute here; unsafe links and unpublished targets render as
// plain text, as on the page.
export async function feedHTML(body: Post['body'], locale: string) {
  if (!body?.root) return ''
  const { image, target } = await richTextTargets(body.root)
  const absolute = (path: string) => absoluteURL(localePath(path, locale))
  const link = ({ node, nodesToHTML }: LinkArgs) => {
    const { fields } = node as unknown as LexicalNode
    const children = nodesToHTML({ nodes: node.children }).join('')
    const internal =
      fields?.linkType === 'internal' ? target(fields.doc?.relationTo, fields.doc?.value) : null
    const href = internal
      ? absolute(internal.path)
      : fields?.linkType !== 'internal' && fields?.url && safeLink(fields.url)
        ? fields.url.startsWith('/')
          ? absolute(fields.url)
          : fields.url
        : null
    return href ? `<a href="${xml(href)}">${children}</a>` : children
  }
  const converters: HTMLConverters = {
    ...defaultHTMLConverters,
    link,
    autolink: link,
    upload: ({ node }) => {
      const { value, fields } = node as unknown as LexicalNode
      const media = image(value)
      if (!media?.url) return ''
      const src = absoluteURL(imageSrc(media.url))
      if (!media.mimeType?.startsWith('image/'))
        return `<p><a href="${xml(src)}">${xml(media.filename || 'Download')}</a></p>`
      const alt = (fields as { alt?: string } | undefined)?.alt || media.alt || ''
      const size =
        media.width && media.height ? ` width="${media.width}" height="${media.height}"` : ''
      return `<img src="${xml(src)}" alt="${xml(alt)}"${size} />`
    },
    relationship: ({ node }) => {
      const { relationTo, value } = node as unknown as LexicalNode
      const found = target(relationTo, value)
      return found ? `<p><a href="${xml(absolute(found.path))}">${xml(found.title)}</a></p>` : ''
    },
  }
  return convertLexicalToHTML({
    data: body as unknown as SerializedEditorState,
    converters,
    disableContainer: true,
  })
}

// RSS 2.0 feed of the 30 newest published posts in the request language, by date whatever the
// blog's listing order, each with its full text, authors, categories and lead image (rendered
// per request, src/app/(draft)).
export async function feedResponse(params: Promise<{ view?: string; locale: string }>) {
  enterSite(await params, '/blog/feed.xml')
  if (!(await siteSnapshot())) return new Response('Not found', { status: 404 })
  const locale = await siteLocale()
  const settings = await (await siteCMS()).findGlobal({ slug: 'site-settings' })
  const production = process.env.SITE_ENV === 'production' && (await siteView()) === 'live'
  const newest = (await blogPosts())
    .filter((p) => !production || indexable(p, `/blog/${p.slug}`, true))
    .sort(byNewest)
    .slice(0, FEED_SIZE)
  const posts = await loadPosts(newest)
  const link = absoluteURL(localePath('/blog', locale))
  const items = await Promise.all(
    posts.map(async (p) => {
      const url = absoluteURL(localePath(`/blog/${p.slug}`, locale))
      const date = new Date(dateOf(p)).toUTCString()
      const authors = (p.authors ?? []).flatMap((a) =>
        typeof a === 'object' && a ? [`<dc:creator>${xml(a.name)}</dc:creator>`] : [],
      )
      const categories = (p.categories ?? []).flatMap((c) =>
        typeof c === 'object' && c ? [`<category>${xml(c.title)}</category>`] : [],
      )
      const hero = p.heroMedia?.image
      const media = hero && typeof hero === 'object' ? (hero as Media) : null
      const enclosure =
        media?.url && media.mimeType?.startsWith('image/')
          ? `<enclosure url="${xml(absoluteURL(imageSrc(media.url)))}" type="${xml(media.mimeType)}" length="${media.filesize || 0}"/>`
          : ''
      const html = await feedHTML(p.body, locale)
      return [
        `<item><title>${xml(p.title)}</title><link>${xml(url)}</link>`,
        `<guid isPermaLink="true">${xml(url)}</guid><pubDate>${date}</pubDate>`,
        ...authors,
        ...categories,
        `<description>${xml(p.seo?.description || p.summary)}</description>`,
        html ? `<content:encoded>${xml(html)}</content:encoded>` : '',
        enclosure,
        '</item>',
      ].join('')
    }),
  )
  const body = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${xml(settings.companyName)}</title><link>${xml(link)}</link><description>${xml(settings.description || settings.companyName)}</description><language>${xml(locale)}</language><atom:link href="${xml(absoluteURL(localePath('/blog/feed.xml', locale)))}" rel="self" type="application/rss+xml"/>${items.join('')}</channel></rss>`
  return new Response(body, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      ...(production ? {} : { 'X-Robots-Tag': 'noindex' }),
    },
  })
}
