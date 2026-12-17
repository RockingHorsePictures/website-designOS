import type { Metadata } from 'next'
import type { Page, CaseStudy, Service, Post, SiteSetting, Media } from '@/payload-types'
import { defaultLocale, localePath } from '../locales'
import { absoluteURL, type ContentCollection } from '../urls'
import { searchDescription, searchTitle } from './snippet'
import { plainText } from '../markdown'
import { interfaceText, translator, type TextKey, type Translate } from '../interface-text'
import { allSections, shownSections, type Composition } from '../../editor/registry/schema'
import { renderTime } from '../schedule'
import { docPath } from '../page-paths'

export type SearchDoc = Page | CaseStudy | Service | Post
// Language context for a page: the current language and every language the site publishes.
export type LocaleContext = { current: string; enabled: string[] }
// Canonical and hreflang alternates for a path in every published language.
export function languageAlternates(path: string, locales?: LocaleContext) {
  const current = locales?.current || defaultLocale
  const canonical = absoluteURL(localePath(path, current))
  if (!locales || locales.enabled.length < 2) return { canonical }
  return {
    canonical,
    languages: {
      ...Object.fromEntries(locales.enabled.map((l) => [l, absoluteURL(localePath(path, l))])),
      'x-default': absoluteURL(path),
    },
  }
}
// The canonical for a page with a "Canonical URL override". The override is one address for every
// language, so one on this site is given in the page's language (and, when it is the page's own
// address, keeps the language alternates). One on another site is used as it is, alone.
export function canonicalOverride(path: string, override: string, locales?: LocaleContext) {
  let target: URL
  try {
    target = new URL(override)
  } catch {
    return { canonical: override }
  }
  if (target.origin !== new URL(absoluteURL('/')).origin) return { canonical: override }
  const targetPath = `${stripLocale(target.pathname, locales)}${target.search}`
  if (targetPath === path) return languageAlternates(path, locales)
  return { canonical: absoluteURL(localePath(targetPath, locales?.current || defaultLocale)) }
}
// An address on this site without its language prefix (`/fr/about` → `/about`).
function stripLocale(pathname: string, locales?: LocaleContext) {
  const first = pathname.split('/')[1]
  return locales?.enabled.includes(first) && first !== defaultLocale
    ? pathname.slice(first.length + 1) || '/'
    : pathname
}
// Each collection's listing page, and the interface phrase that names it.
export const collectionIndex: Record<ContentCollection, { path: string; text: TextKey } | null> = {
  pages: null,
  services: { path: '/services', text: 'services' },
  'case-studies': { path: '/case-studies', text: 'caseStudies' },
  posts: { path: '/blog', text: 'blog' },
}
// An image's sharing address: its 1200×630 crop around the focal point when it has one (images
// uploaded before that crop existed, or smaller than it, share their original).
const mediaURL = (value: unknown) => {
  if (!value || typeof value !== 'object' || !('url' in value) || typeof value.url !== 'string')
    return undefined
  const social = (value as { sizes?: { social?: { url?: unknown } | null } | null }).sizes?.social
  return absoluteURL(typeof social?.url === 'string' && social.url ? social.url : value.url)
}
export const indexable = (
  doc: {
    _status?: string | null
    demo?: boolean | null
    visibility?: string | null
    seo?: { noindex?: boolean | null; canonical?: string | null } | null
  },
  path: string,
  production = process.env.SITE_ENV === 'production',
) =>
  production &&
  doc._status === 'published' &&
  !doc.demo &&
  doc.visibility !== 'password' &&
  !doc.seo?.noindex &&
  (!doc.seo?.canonical || doc.seo.canonical === absoluteURL(path))
export function metadataFor(
  doc: SearchDoc,
  collection: ContentCollection,
  settings: SiteSetting,
  preview = false,
  locales?: LocaleContext,
): Metadata {
  const path = docPath(collection, doc)
  const url = absoluteURL(localePath(path, locales?.current))
  const locked = 'visibility' in doc && doc.visibility === 'password'
  const title = searchTitle({
    seoTitle: doc.seo?.title,
    title: doc.title,
    slug: doc.slug,
    collection,
    company: settings.companyName,
  })
  const description = searchDescription({
    seoDescription: doc.seo?.description,
    summary: doc.summary,
    siteDescription: settings.description,
    locked,
  })
  const socialImage = locked
    ? absoluteURL(`/og?path=${encodeURIComponent(localePath(path, locales?.current))}`)
    : mediaURL(doc.seo?.socialImage) ||
      mediaURL(doc.heroMedia?.image) ||
      mediaURL(settings.defaultShareImage) ||
      // Generated from the page title when nothing else is set.
      absoluteURL(`/og?path=${encodeURIComponent(localePath(path, locales?.current))}`)
  const article = collection === 'case-studies' || collection === 'posts'
  const alternates = languageAlternates(path, locales)
  return {
    // Complete already (searchTitle), so the layout's template is not added again.
    title: { absolute: title },
    description,
    alternates: doc.seo?.canonical
      ? canonicalOverride(path, doc.seo.canonical, locales)
      : alternates,
    robots: {
      index: !preview && indexable(doc, docPath(collection, doc)),
      follow: !preview,
    },
    openGraph: {
      type: article ? 'article' : 'website',
      siteName: settings.companyName,
      locale: (locales && locales.current !== defaultLocale
        ? locales.current
        : settings.language || 'en'
      ).replace('-', '_'),
      title: (!locked && doc.seo?.socialTitle) || title,
      description: (!locked && doc.seo?.socialDescription) || description,
      url,
      ...(article && doc.publishedAt ? { publishedTime: doc.publishedAt } : {}),
      ...(article ? { modifiedTime: doc.updatedAt } : {}),
      ...(socialImage ? { images: [socialImage] } : {}),
    },
    twitter: {
      card: socialImage ? 'summary_large_image' : 'summary',
      title: (!locked && doc.seo?.socialTitle) || title,
      description: (!locked && doc.seo?.socialDescription) || description,
      ...(socialImage ? { images: [socialImage] } : {}),
    },
  }
}
export function imageSchema(media: Media) {
  return media.url
    ? {
        '@type': 'ImageObject',
        contentUrl: absoluteURL(media.url),
        width: media.width,
        height: media.height,
        caption: media.caption || undefined,
      }
    : undefined
}
export function organizationSchema(settings: SiteSetting) {
  const origin = absoluteURL('/')
  const logo = mediaURL(settings.logo)
  return {
    '@type': settings.organizationType || 'Organization',
    '@id': `${origin}#organization`,
    name: settings.companyName,
    url: origin,
    ...(settings.description ? { description: settings.description } : {}),
    ...(logo ? { logo: { '@type': 'ImageObject', url: logo } } : {}),
    ...(settings.email ? { email: settings.email } : {}),
    ...(settings.phone ? { telephone: settings.phone } : {}),
    ...(settings.address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: settings.address.trim().replace(/\s*\n\s*/g, ', '),
          },
        }
      : {}),
    ...(settings.email || settings.phone
      ? {
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            ...(settings.email ? { email: settings.email } : {}),
            ...(settings.phone ? { telephone: settings.phone } : {}),
          },
        }
      : {}),
    ...(settings.socialLinks?.length
      ? { sameAs: settings.socialLinks.map((s) => s.url).filter((u) => /^https?:/.test(u)) }
      : {}),
  }
}
// `locale`: the page's language, so each step points at that language's address.
export function breadcrumbSchema(items: { name: string; path: string }[], locale?: string) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absoluteURL(localePath(item.path, locale)),
    })),
  }
}
// Structured data mirrors visible content only: FAQ and video entries come from rendered sections.
// The poster images of a composition's Video sections, whose addresses the caller looks up
// (`media` URLs by ID) for `thumbnailUrl`.
export const videoPosterIds = (composition: Composition | null | undefined) =>
  allSections(composition?.content || []).flatMap((s) =>
    s.type === 'Video' && typeof s.props.poster.image === 'number' ? [s.props.poster.image] : [],
  )
// A Video section's thumbnail: its poster image, or else YouTube's own. Vimeo has no fixed
// thumbnail address, so a Vimeo video needs a poster to be listed (thumbnailUrl is required).
function videoThumbnail(
  props: { provider: string; videoId: string; poster: { image: number | null } },
  posters: Record<number, string>,
) {
  const poster = props.poster.image === null ? undefined : posters[props.poster.image]
  if (poster) return absoluteURL(poster)
  return props.provider === 'youtube'
    ? `https://i.ytimg.com/vi/${props.videoId}/hqdefault.jpg`
    : null
}
export function sectionSchemas(
  composition: Composition | null | undefined,
  pageURL: string,
  posters: Record<number, string> = {},
) {
  const graph: Record<string, unknown>[] = []
  const content = allSections(shownSections(composition?.content || [], renderTime()))
  const faqs = content.flatMap((s) =>
    s.type === 'FAQ' && s.props.structuredData
      ? s.props.items.filter((i) => i.question.trim() && i.answer.trim())
      : [],
  )
  if (faqs.length)
    graph.push({
      '@type': 'FAQPage',
      '@id': `${pageURL}#faq`,
      mainEntity: faqs.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: plainText(item.answer) },
      })),
    })
  for (const s of content) {
    if (s.type !== 'Video') continue
    const thumbnailUrl = videoThumbnail(s.props, posters)
    if (
      s.props.videoId &&
      s.props.title &&
      s.props.description &&
      s.props.uploadDate &&
      thumbnailUrl
    )
      graph.push({
        '@type': 'VideoObject',
        name: s.props.title,
        description: plainText(s.props.description),
        uploadDate: s.props.uploadDate,
        thumbnailUrl,
        embedUrl:
          s.props.provider === 'youtube'
            ? `https://www.youtube-nocookie.com/embed/${s.props.videoId}`
            : `https://player.vimeo.com/video/${s.props.videoId}`,
        ...(s.props.transcript ? { transcript: plainText(s.props.transcript) } : {}),
      })
  }
  return graph
}
export function schemaFor(
  doc: SearchDoc,
  collection: ContentCollection,
  settings: SiteSetting,
  composition?: Composition | null,
  locale?: string,
  // Interface phrases in the page language (src/lib/interface-text); English when not given.
  t: Translate = translator(interfaceText(defaultLocale)),
  // The pages above a nested page, top first (src/lib/page-paths.ts).
  trail: { name: string; path: string }[] = [],
  // Media URLs by ID for the composition's video posters (videoPosterIds).
  posters: Record<number, string> = {},
) {
  const origin = absoluteURL('/')
  const path = docPath(collection, doc)
  const url = absoluteURL(localePath(path, locale))
  const index = collectionIndex[collection]
  const language = locale && locale !== defaultLocale ? locale : settings.language || 'en'
  const home = collection === 'pages' && doc.slug === 'home'
  const graph: Record<string, unknown>[] = [
    organizationSchema(settings),
    {
      '@type': 'WebSite',
      '@id': `${origin}#website`,
      url: origin,
      name: settings.companyName,
      inLanguage: language,
      publisher: { '@id': `${origin}#organization` },
    },
    breadcrumbSchema(
      [
        { name: settings.companyName, path: '/' },
        ...(index ? [{ name: t(index.text), path: index.path }] : []),
        ...trail,
        ...(home ? [] : [{ name: doc.title, path }]),
      ],
      locale,
    ),
    {
      '@type': 'WebPage',
      '@id': `${url}#page`,
      url,
      name: doc.seo?.title || doc.title,
      description: doc.seo?.description || doc.summary,
      inLanguage: language,
      isPartOf: { '@id': `${origin}#website` },
      ...(doc.updatedAt ? { dateModified: doc.updatedAt } : {}),
      ...(doc.seo?.topic ? { about: { '@type': 'Thing', name: doc.seo.topic } } : {}),
    },
  ]
  if (collection === 'services')
    graph.push({
      '@type': 'Service',
      '@id': `${url}#service`,
      name: doc.title,
      description: doc.summary,
      url,
      provider: { '@id': `${origin}#organization` },
      mainEntityOfPage: { '@id': `${url}#page` },
    })
  if (collection === 'case-studies')
    graph.push({
      '@type': 'CreativeWork',
      '@id': `${url}#work`,
      name: doc.title,
      abstract: doc.summary,
      url,
      creator: { '@id': `${origin}#organization` },
      ...('year' in doc && doc.year ? { dateCreated: String(doc.year) } : {}),
      ...('client' in doc && doc.client && typeof doc.client === 'object'
        ? { sourceOrganization: { '@type': 'Organization', name: doc.client.name } }
        : {}),
      mainEntityOfPage: { '@id': `${url}#page` },
    })
  if (collection === 'posts') {
    const post = doc as Post
    graph.push({
      '@type': 'BlogPosting',
      '@id': `${url}#article`,
      headline: doc.seo?.title || doc.title,
      description: doc.seo?.description || doc.summary,
      url,
      inLanguage: language,
      datePublished: post.date || post.publishedAt || post.createdAt,
      dateModified: post.updatedAt,
      mainEntityOfPage: { '@id': `${url}#page` },
      publisher: { '@id': `${origin}#organization` },
      ...(mediaURL(doc.heroMedia?.image) ? { image: mediaURL(doc.heroMedia?.image) } : {}),
      ...(post.authors?.some((a) => typeof a === 'object')
        ? {
            author: post.authors.flatMap((a) =>
              typeof a === 'object'
                ? [
                    {
                      '@type': 'Person',
                      name: a.name,
                      jobTitle: a.role,
                      ...(a.slug
                        ? { url: absoluteURL(localePath(`/team/${a.slug}`, locale)) }
                        : {}),
                    },
                  ]
                : [],
            ),
          }
        : { author: { '@id': `${origin}#organization` } }),
      ...(post.categories?.some((c) => typeof c === 'object')
        ? {
            articleSection: post.categories.flatMap((c) =>
              typeof c === 'object' ? [c.title] : [],
            ),
          }
        : {}),
    })
  }
  const image = doc.heroMedia?.image
  if (image && typeof image === 'object') {
    const schema = imageSchema(image)
    if (schema) graph.push(schema)
  }
  if (
    'video' in doc &&
    doc.video?.vimeoId &&
    doc.video.title &&
    doc.video.description &&
    doc.video.uploadDate &&
    typeof doc.video.poster === 'object' &&
    doc.video.poster?.url
  )
    graph.push({
      '@type': 'VideoObject',
      name: doc.video.title,
      description: doc.video.description,
      uploadDate: doc.video.uploadDate,
      thumbnailUrl: absoluteURL(doc.video.poster.url),
      embedUrl: `https://player.vimeo.com/video/${doc.video.vimeoId}`,
    })
  graph.push(...sectionSchemas(composition, url, posters))
  return { '@context': 'https://schema.org', '@graph': graph }
}
export function serializeSchema(schema: unknown) {
  return JSON.stringify(schema).replace(/</g, '\\u003c')
}
