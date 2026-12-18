import type { Metadata } from 'next'
import type { Page, CaseStudy, Service, Post, SiteSetting, Media } from '@/payload-types'
import { defaultLocale, localePath } from '../locales'
import { absoluteURL, type ContentCollection } from '../urls'
import { searchDescription, searchTitle } from './snippet'
import { plainText } from '../markdown'
import { interfaceText, translator, type TextKey, type Translate } from '../interface-text'
import {
  allSections,
  openingOf,
  shownSections,
  type Composition,
} from '../../editor/registry/schema'
import { renderTime } from '../schedule'
import { docPath } from '../page-paths'
import { clockTime, localBusinessTypes } from '../../cms/fields/entity'
import { citationSchema, type PublicFact } from '../public-facts'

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
// A person's identity across the site: their team page in the main language, so every language,
// post and the organisation point at the same person.
export const personId = (slug: string) => `${absoluteURL(`/team/${slug}`)}#person`
export type PersonSummary = { id: number; name: string; slug?: string | null }
// What the home page adds to the organisation's entry (src/lib/search/organisation.ts).
export type OrganisationDetails = {
  founders: PersonSummary[]
  employees: PersonSummary[]
  services: string[]
}
const personRef = (p: PersonSummary) => ({
  '@type': 'Person',
  ...(p.slug ? { '@id': personId(p.slug), url: absoluteURL(`/team/${p.slug}`) } : {}),
  name: p.name,
})
const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.map((v) => v?.trim()).filter((v): v is string => Boolean(v))),
]
const placeNames = (rows: { name?: string | null }[] | null | undefined) =>
  unique((rows ?? []).map((r) => r.name))
const httpsOnly = (url: string | null | undefined) => (url && /^https?:/.test(url) ? url : null)
// The address in parts when any is set (Site settings → Address for search engines), else as
// visitors see it.
function postalAddress(settings: SiteSetting) {
  const p = settings.postalAddress
  const parts = {
    streetAddress: p?.streetAddress?.trim(),
    addressLocality: p?.locality?.trim(),
    addressRegion: p?.region?.trim(),
    postalCode: p?.postalCode?.trim(),
    addressCountry: p?.country?.trim(),
  }
  if (Object.values(parts).some(Boolean))
    return {
      '@type': 'PostalAddress',
      ...Object.fromEntries(Object.entries(parts).filter(([, v]) => v)),
    }
  return settings.address?.trim()
    ? {
        '@type': 'PostalAddress',
        streetAddress: settings.address.trim().replace(/\s*\n\s*/g, ', '),
      }
    : null
}
// A local business's map position and opening hours (Site settings → Local business details).
function localBusiness(settings: SiteSetting) {
  if (!localBusinessTypes.includes(settings.organizationType ?? '')) return {}
  const { latitude, longitude } = settings.geo ?? {}
  const hours = (settings.openingHours ?? []).filter(
    (h) => h.days?.length && clockTime(h.opens) === true && clockTime(h.closes) === true,
  )
  return {
    ...(typeof latitude === 'number' && typeof longitude === 'number'
      ? { geo: { '@type': 'GeoCoordinates', latitude, longitude } }
      : {}),
    ...(hours.length
      ? {
          openingHoursSpecification: hours.map((h) => ({
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: h.days,
            opens: h.opens,
            closes: h.closes,
          })),
        }
      : {}),
  }
}
// The organisation. Every page names it; the home page adds its people and expertise (`details`).
export function organizationSchema(settings: SiteSetting, details?: OrganisationDetails) {
  const origin = absoluteURL('/')
  const logo = mediaURL(settings.logo)
  const address = postalAddress(settings)
  const areaServed = placeNames(settings.areaServed)
  const sameAs = unique([
    ...(settings.socialLinks ?? []).map((s) => httpsOnly(s.url)),
    ...(settings.profiles ?? []).map((p) => httpsOnly(p.url)),
  ])
  const knowsAbout = unique([
    ...(settings.knowsAbout ?? []).map((k) => k.topic),
    ...(details?.services ?? []),
  ])
  return {
    '@type': settings.organizationType || 'Organization',
    '@id': `${origin}#organization`,
    name: settings.companyName,
    url: origin,
    ...(settings.description ? { description: settings.description } : {}),
    // Google reads a logo's url; schema.org's ImageObject names its file in contentUrl.
    ...(logo ? { logo: { '@type': 'ImageObject', url: logo, contentUrl: logo } } : {}),
    ...(settings.email ? { email: settings.email } : {}),
    ...(settings.phone ? { telephone: settings.phone } : {}),
    ...(address ? { address } : {}),
    ...localBusiness(settings),
    ...(areaServed.length ? { areaServed } : {}),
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
    ...(sameAs.length ? { sameAs } : {}),
    ...(knowsAbout.length ? { knowsAbout } : {}),
    ...(details?.founders.length ? { founder: details.founders.map(personRef) } : {}),
    ...(details?.employees.length ? { employee: details.employees.map(personRef) } : {}),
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
  // Visible questions and answers: FAQ sections and Key answers that ask a question. FAQPage
  // describes them for search and answer engines; it doesn't promise a rich result.
  const faqs = content.flatMap((s) =>
    s.type === 'FAQ' && s.props.structuredData
      ? s.props.items.filter((i) => i.question.trim() && i.answer.trim())
      : s.type === 'KeyAnswer' &&
          s.props.structuredData &&
          s.props.question.trim() &&
          s.props.answer.trim()
        ? [{ question: s.props.question, answer: s.props.answer }]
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
export type SchemaExtras = {
  media?: Record<number, string>
  organisation?: OrganisationDetails
  // The Approved Facts the page cites in its Citation and Sources sections, as shown.
  citations?: PublicFact[]
}
// The image the page leads with: its lead image (Hero media), or else its first section's when
// that is an opening section (a Hero, or a site section that declares one).
export const leadImageId = (composition: Composition | null | undefined) =>
  openingOf(shownSections(composition?.content || [], renderTime())[0])?.image ?? null
export const schemaMediaIds = (composition: Composition | null | undefined) => {
  const lead = leadImageId(composition)
  return [...new Set([...videoPosterIds(composition), ...(lead === null ? [] : [lead])])]
}
function leadImage(
  doc: SearchDoc,
  composition: Composition | null | undefined,
  media: Record<number, string>,
) {
  const own = doc.heroMedia?.image
  if (own && typeof own === 'object' && own.url) return imageSchema(own as Media)
  const id = leadImageId(composition)
  const url = id === null ? undefined : media[id]
  return url ? { '@type': 'ImageObject', contentUrl: absoluteURL(url) } : undefined
}
// A service's kind and the places it is offered (the organisation's when it names none).
function serviceDetails(doc: Service, settings: SiteSetting) {
  const own = placeNames(doc.areaServed)
  const areaServed = own.length ? own : placeNames(settings.areaServed)
  return {
    ...(doc.serviceType?.trim() ? { serviceType: doc.serviceType.trim() } : {}),
    ...(areaServed.length ? { areaServed } : {}),
  }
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
  // What the page's caller looked up: media URLs by ID for the composition's video posters and
  // lead image (schemaMediaIds), and on the home page the organisation's people and services.
  extra: SchemaExtras = {},
) {
  const posters = extra.media ?? {}
  const origin = absoluteURL('/')
  const path = docPath(collection, doc)
  const url = absoluteURL(localePath(path, locale))
  const index = collectionIndex[collection]
  const language = locale && locale !== defaultLocale ? locale : settings.language || 'en'
  const home = collection === 'pages' && doc.slug === 'home'
  const lead = leadImage(doc, composition, posters)
  const graph: Record<string, unknown>[] = [
    organizationSchema(settings, extra.organisation),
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
      ...(lead ? { primaryImageOfPage: lead } : {}),
      ...(extra.citations?.length ? { citation: extra.citations.map(citationSchema) } : {}),
      // A person's signed-off review (never set by AI: src/cms/fields/shared.ts).
      ...(doc.lastReviewed && doc.reviewedBy && typeof doc.reviewedBy === 'object'
        ? {
            lastReviewed: doc.lastReviewed,
            reviewedBy: personRef({
              id: doc.reviewedBy.id,
              name: doc.reviewedBy.name,
              slug: doc.reviewedBy.slug,
            }),
          }
        : {}),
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
      ...serviceDetails(doc as Service, settings),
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
                      ...(a.slug ? { '@id': personId(a.slug) } : {}),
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
