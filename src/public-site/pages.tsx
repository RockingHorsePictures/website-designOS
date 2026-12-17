import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import {
  enterSite,
  siteCMS,
  siteView,
  siteBody,
  siteLocale,
  localeContext,
  requireLocale,
  siteText,
} from '@/lib/site'
import { englishText } from '@/lib/interface-text/english'
import { findContent, previewUser } from '@/lib/cms'
import { ContentImage, ContentView } from '@/components/site/ContentView'
import { ContentIndex, indexMetadata } from '@/components/site/ContentIndex'
import {
  BlogIndex,
  blogCategories,
  blogMetadata,
  blogPosts,
  pageNumber,
} from '@/components/site/Blog'
import { SiteLink as Link } from '@/components/site/SiteLink'
import {
  breadcrumbSchema,
  languageAlternates,
  metadataFor,
  organizationSchema,
  personId,
  serializeSchema,
} from '@/lib/search/metadata'
import { listingOrder, querySort, sortDocs } from '@/lib/ordering'
import { absoluteURL, contentCollections, safeLink, type ContentCollection } from '@/lib/urls'
import { docPath, maxPageDepth } from '@/lib/page-paths'
import { SiteRichText } from '@/components/site/SiteRichText'
import { dateFormatter } from '@/components/site/Sections'
import { defaultLocale, localePath, sitePrefix } from '@/lib/locales'
import { bodySearchIndex, searchDocuments, searchSite } from '@/lib/site-search'
import { PageFrame } from './frame'

// The public site's pages, shared by the cached Live routes (src/app/(site)) and the per-request
// ones (src/app/(draft)). Each starts by taking the view and language from its route (enterSite).
// Cached pages never read the query string: the proxy sends requests that need it (search,
// later pages of a listing) to the per-request routes.

type Route<T = object> = { params: Promise<{ view?: string; locale: string } & T> }
type Query<T> = { searchParams?: Promise<T> }
const cached = (route: { view?: string }) => !route.view

// Home
export async function homeMetadata({ params }: Route): Promise<Metadata> {
  enterSite(await params, '/')
  const doc = await findContent('pages', 'home')
  return doc
    ? metadataFor(
        doc,
        'pages',
        await (await siteCMS()).findGlobal({ slug: 'site-settings' }),
        Boolean(await previewUser()),
        await localeContext(),
      )
    : { title: (await siteText()).t('comingSoon'), robots: { index: false, follow: false } }
}
export async function HomePage({ params }: Route) {
  enterSite(await params, '/')
  await requireLocale()
  const doc = await findContent('pages', 'home')
  if (!doc) notFound()
  return (
    <PageFrame path="/">
      <ContentView
        doc={doc}
        collection="pages"
        settings={await (await siteCMS()).findGlobal({ slug: 'site-settings' })}
      />
    </PageFrame>
  )
}

// Pages, and services, case studies and posts under their listings.
const nested: Record<string, ContentCollection> = {
  services: 'services',
  'case-studies': 'case-studies',
  blog: 'posts',
}
// Pages may be nested (/about/team): the last part names the page, since page slugs are unique
// across the site (src/lib/page-paths.ts). Listings own their top-level names.
const resolve = (path: string[]): [ContentCollection, string] | null =>
  path.length === 2 && nested[path[0]]
    ? [nested[path[0]], path[1]]
    : path.length >= 1 && path.length <= maxPageDepth && !nested[path[0]]
      ? ['pages', path[path.length - 1]]
      : null
// The record at an address, and whether the address is its own (a nested page asked for under the
// wrong parent, or a page's old place, is sent to where it is now).
async function contentAt(path: string[]) {
  const found = resolve(path)
  const doc = found && (await findContent(...found))
  if (!doc) return null
  const own = docPath(found![0], doc as { slug?: unknown; path?: unknown })
  return { collection: found![0], doc, own, exact: own === `/${path.join('/')}` }
}
type PathRoute = Route<{ path: string[] }>
export async function contentMetadata({ params }: PathRoute): Promise<Metadata> {
  const route = await params
  enterSite(route, `/${route.path.join('/')}`)
  const at = await contentAt(route.path)
  return at
    ? metadataFor(
        at.doc,
        at.collection,
        await (await siteCMS()).findGlobal({ slug: 'site-settings' }),
        Boolean(await previewUser()),
        await localeContext(),
      )
    : { title: (await siteText()).t('pageNotFound'), robots: { index: false } }
}
export async function ContentPage({ params }: PathRoute) {
  const route = await params
  const path = `/${route.path.join('/')}`
  enterSite(route, path)
  await requireLocale()
  const at = await contentAt(route.path)
  const payload = await siteCMS()
  const prefix = async () => {
    const view = await siteView()
    return view === 'preview' ? '/preview' : view === 'workspace' ? '/workspace-preview' : ''
  }
  if (at && !at.exact)
    permanentRedirect(`${await prefix()}${localePath(at.own, await siteLocale())}`)
  const doc = at?.doc
  if (!doc) {
    const { docs } = await payload.find({
      collection: 'redirects',
      where: { from: { equals: path } },
      limit: 1,
    })
    if (docs[0]) permanentRedirect(`${await prefix()}${localePath(docs[0].to, await siteLocale())}`)
    notFound()
  }
  return (
    <PageFrame path={path}>
      <ContentView
        doc={doc}
        collection={at!.collection}
        settings={await payload.findGlobal({ slug: 'site-settings' })}
      />
    </PageFrame>
  )
}

// Services and case studies listings.
export const indexPage = (collection: 'services' | 'case-studies') => ({
  metadata: async ({ params }: Route) => {
    enterSite(await params, `/${collection}`)
    return indexMetadata(collection)
  },
  Page: async ({ params }: Route) => {
    enterSite(await params, `/${collection}`)
    return (
      <PageFrame path={`/${collection}`}>
        <ContentIndex collection={collection} />
      </PageFrame>
    )
  },
})

// Blog and its categories. Later pages (?page=2) are rendered per request.
type PageQuery = Query<{ page?: string }>
async function listingPage(route: { view?: string }, searchParams: PageQuery['searchParams']) {
  return cached(route) ? 1 : pageNumber((await searchParams)?.page)
}
export async function blogPageMetadata({ params, searchParams }: Route & PageQuery) {
  const route = await params
  enterSite(route, '/blog')
  return blogMetadata(
    (await siteText()).t('blog'),
    '/blog',
    await listingPage(route, searchParams),
    (await blogPosts()).length,
  )
}
export async function BlogPage({ params, searchParams }: Route & PageQuery) {
  const route = await params
  enterSite(route, '/blog')
  await requireLocale()
  return (
    <PageFrame path="/blog">
      <BlogIndex
        title={(await siteText()).t('blog')}
        path="/blog"
        page={await listingPage(route, searchParams)}
      />
    </PageFrame>
  )
}
type CategoryRoute = Route<{ slug: string }> & PageQuery
async function category(slug: string) {
  return (await blogCategories()).find((c) => c.slug === slug) || null
}
export async function categoryMetadata({ params, searchParams }: CategoryRoute) {
  const route = await params
  enterSite(route, `/blog/category/${route.slug}`)
  const found = await category(route.slug)
  if (!found) return { title: (await siteText()).t('pageNotFound'), robots: { index: false } }
  return blogMetadata(
    found.title,
    `/blog/category/${found.slug}`,
    await listingPage(route, searchParams),
    (await blogPosts({ category: found.id })).length,
  )
}
export async function CategoryPage({ params, searchParams }: CategoryRoute) {
  const route = await params
  const path = `/blog/category/${route.slug}`
  enterSite(route, path)
  await requireLocale()
  const found = await category(route.slug)
  if (!found) notFound()
  return (
    <PageFrame path={path}>
      <BlogIndex
        title={found.title}
        path={path}
        page={await listingPage(route, searchParams)}
        category={found}
      />
    </PageFrame>
  )
}

// Team.
async function people() {
  const payload = await siteCMS()
  const order = listingOrder('team-members', await payload.findGlobal({ slug: 'site-settings' }))
  const { docs } = await payload.find({
    collection: 'team-members',
    overrideAccess: false,
    user: await previewUser(),
    limit: 200,
    sort: querySort('team-members', order),
  })
  return sortDocs(docs, 'team-members', order)
}
export async function teamMetadata({ params }: Route): Promise<Metadata> {
  enterSite(await params, '/team')
  const settings = await (await siteCMS()).findGlobal({ slug: 'site-settings' })
  const live = (await siteView()) === 'live' && process.env.SITE_ENV === 'production'
  const team = await people()
  const { t } = await siteText()
  return {
    title: { absolute: `${t('team')} | ${settings.companyName}` },
    description: `The people at ${settings.companyName}: ${team
      .slice(0, 5)
      .map((p) => `${p.name}, ${p.role}`)
      .join('; ')}.`,
    alternates: languageAlternates('/team', await localeContext()),
    robots: { index: live && team.length > 0, follow: live },
  }
}
export async function TeamPage({ params }: Route) {
  enterSite(await params, '/team')
  await requireLocale()
  const docs = await people()
  const settings = await (await siteCMS()).findGlobal({ slug: 'site-settings' })
  const locale = await siteLocale()
  const { t } = await siteText()
  const org = organizationSchema(settings)
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      org,
      breadcrumbSchema(
        [
          { name: settings.companyName, path: '/' },
          { name: t('team'), path: '/team' },
        ],
        locale,
      ),
      {
        '@type': 'AboutPage',
        '@id': `${absoluteURL(localePath('/team', locale))}#page`,
        url: absoluteURL(localePath('/team', locale)),
        name: t('team'),
        inLanguage: locale !== defaultLocale ? locale : settings.language || 'en',
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: docs.map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: {
              '@type': 'Person',
              ...(p.slug ? { '@id': personId(p.slug) } : {}),
              name: p.name,
              jobTitle: p.role,
              ...(p.slug ? { url: absoluteURL(localePath(`/team/${p.slug}`, locale)) } : {}),
              worksFor: { '@id': org['@id'] },
            },
          })),
        },
      },
    ],
  }
  return (
    <PageFrame path="/team">
      <section>
        <h1>{t('team')}</h1>
        <ul>
          {docs.map((p) => (
            <li key={p.id}>
              <h2>{p.slug ? <Link href={`/team/${p.slug}`}>{p.name}</Link> : p.name}</h2>
              <p>{p.role}</p>
              <ContentImage asset={p.portrait} />
              <p>{p.bio}</p>
            </li>
          ))}
        </ul>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeSchema(schema) }}
        />
      </section>
    </PageFrame>
  )
}

// A person's page: who they are and the posts they wrote (/team/<slug>).
type PersonRoute = Route<{ slug: string }>
async function person(slug: string) {
  return (await people()).find((p) => p.slug === slug && p.active !== false) || null
}
export async function personMetadata({ params }: PersonRoute): Promise<Metadata> {
  const route = await params
  const path = `/team/${route.slug}`
  enterSite(route, path)
  const found = await person(route.slug)
  const { t } = await siteText()
  if (!found) return { title: t('pageNotFound'), robots: { index: false } }
  const settings = await (await siteCMS()).findGlobal({ slug: 'site-settings' })
  const live = (await siteView()) === 'live' && process.env.SITE_ENV === 'production'
  return {
    title: { absolute: `${found.name} | ${settings.companyName}` },
    description: found.bio || `${found.name}, ${found.role} at ${settings.companyName}.`,
    alternates: languageAlternates(path, await localeContext()),
    robots: { index: live && !found.demo, follow: live },
  }
}
export async function PersonPage({ params }: PersonRoute) {
  const route = await params
  const path = `/team/${route.slug}`
  enterSite(route, path)
  await requireLocale()
  const found = await person(route.slug)
  if (!found) notFound()
  const [settings, locale, { t }, written] = await Promise.all([
    (await siteCMS()).findGlobal({ slug: 'site-settings' }),
    siteLocale(),
    siteText(),
    blogPosts({ author: found.id }),
  ])
  const formatDate = dateFormatter(locale)
  const url = absoluteURL(localePath(path, locale))
  const org = organizationSchema(settings)
  const links = (found.links ?? []).filter((l) => l.url && safeLink(l.url))
  const portraitImage = found.portrait?.image
  const portrait =
    portraitImage && typeof portraitImage === 'object' && portraitImage.url
      ? absoluteURL(portraitImage.url)
      : null
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      org,
      breadcrumbSchema(
        [
          { name: settings.companyName, path: '/' },
          { name: t('team'), path: '/team' },
          { name: found.name, path },
        ],
        locale,
      ),
      {
        '@type': 'ProfilePage',
        '@id': `${url}#page`,
        url,
        name: found.name,
        inLanguage: locale !== defaultLocale ? locale : settings.language || 'en',
        mainEntity: {
          '@type': 'Person',
          // The same person in every language, and wherever posts and the organisation name them.
          '@id': personId(route.slug),
          url,
          name: found.name,
          jobTitle: found.role,
          ...(portrait ? { image: portrait } : {}),
          ...(found.bio ? { description: found.bio } : {}),
          worksFor: { '@id': org['@id'] },
          ...(links.some((l) => /^https?:/i.test(l.url!))
            ? { sameAs: links.filter((l) => /^https?:/i.test(l.url!)).map((l) => l.url) }
            : {}),
        },
      },
    ],
  }
  return (
    <PageFrame path={path}>
      <article className="person">
        <nav aria-label={t('breadcrumb')} className="breadcrumb">
          <Link href="/">{t('home')}</Link>
          {' / '}
          <Link href="/team">{t('team')}</Link>
          {' / '}
          <span aria-current="page">{found.name}</span>
        </nav>
        <header className="page-header">
          <h1>{found.name}</h1>
          <p>{found.role}</p>
          <ContentImage asset={found.portrait} preload />
        </header>
        {found.longBio ? <SiteRichText data={found.longBio} /> : found.bio && <p>{found.bio}</p>}
        {links.length > 0 && (
          <ul className="person-links">
            {links.map((l) => (
              <li key={l.id}>
                <Link
                  href={l.url!}
                  {...(l.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {written.length > 0 && (
          <section>
            <h2>{t('postsBy', { name: found.name })}</h2>
            <ul>
              {written.map((p) => {
                const date = p.date || p.publishedAt || p.createdAt
                return (
                  <li key={p.id}>
                    <Link href={`/blog/${p.slug}`}>{p.title}</Link>{' '}
                    <time dateTime={date}>{formatDate(date)}</time>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeSchema(schema) }}
        />
      </article>
    </PageFrame>
  )
}

// Search: always rendered per request (it reads the query).
export async function searchMetadata({ params }: Route): Promise<Metadata> {
  enterSite(await params, '/search')
  return { title: (await siteText()).t('search'), robots: { index: false, follow: true } }
}
// Releases search their saved index (src/lib/search-index.ts); the signed-in workspace searches
// its drafts as the person viewing them.
async function siteSearch(q: string) {
  const [view, locale] = await Promise.all([siteView(), siteLocale()])
  if (view !== 'workspace') {
    const body = await siteBody()
    return body ? searchSite(bodySearchIndex(body, locale), body, q) : []
  }
  const payload = await siteCMS()
  const user = await previewUser()
  const docs = (
    await Promise.all(
      contentCollections.map(async (collection) =>
        (
          await payload.find({
            collection,
            overrideAccess: false,
            user,
            draft: Boolean(user),
            limit: 2000,
            depth: 0,
          })
        ).docs.map((doc) => ({ collection, doc: doc as unknown as Record<string, unknown> })),
      ),
    )
  ).flat()
  return searchDocuments(q, docs, locale)
}
export async function SearchPage({ params, searchParams }: Route & Query<{ q?: string }>) {
  enterSite(await params, '/search')
  await requireLocale()
  const q = String((await searchParams)?.q || '').slice(0, 120)
  const hits = q ? await siteSearch(q) : []
  const { t } = await siteText()
  return (
    <PageFrame path="/search">
      <section className="search-page">
        <h1>{t('search')}</h1>
        <form role="search" method="get" className="site-search">
          <label htmlFor="search-q">{t('searchThisSite')}</label>
          <input id="search-q" name="q" type="search" defaultValue={q} maxLength={120} />
          <button type="submit">{t('search')}</button>
        </form>
        {q && (
          <p role="status">
            {hits.length
              ? t('searchResults', { query: q, count: hits.length })
              : t('noResults', { query: q })}
          </p>
        )}
        <ol className="search-results">
          {hits.map((hit) => (
            <li key={hit.path}>
              <p className="meta">{t(hit.kind)}</p>
              <h2>
                <Link href={hit.path}>{hit.title}</Link>
              </h2>
              <p>{hit.summary}</p>
              {hit.snippet && (
                <p className="search-snippet">
                  {hit.snippet.map((part, i) =>
                    part.mark ? <mark key={i}>{part.text}</mark> : part.text,
                  )}
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </PageFrame>
  )
}

// Editable in Site Settings → Page not found. Offers search and the main navigation. Shown inside
// the layout of the page that was not found, so the view and language are already known.
export async function NotFoundPage() {
  const payload = await siteCMS()
  const [view, locale] = await Promise.all([siteView(), siteLocale()])
  // Keep searches inside the current preview channel and language.
  const { channel, locale: prefix } = sitePrefix(
    `${view === 'preview' ? '/preview' : view === 'workspace' ? '/workspace-preview' : ''}/${locale}`,
  )
  const [settings, navigation] = await Promise.all([
    payload.findGlobal({ slug: 'site-settings' }).catch(() => null),
    payload.findGlobal({ slug: 'navigation' }).catch(() => null),
  ])
  const copy = (settings as { notFound?: { heading?: string; message?: string } } | null)?.notFound
  const { t } = await siteText()
  // The settings' English defaults stand in for an empty field in other languages, so those read
  // the built-in phrase instead.
  const own = (value: string | undefined, english: string) =>
    value && (locale === 'en' || value !== english) ? value : undefined
  return (
    <PageFrame path="/">
      <section className="not-found">
        <h1>{own(copy?.heading, englishText.pageNotFound.text) || t('pageNotFound')}</h1>
        <p>
          {own(copy?.message, englishText.pageNotFoundMessage.text) || t('pageNotFoundMessage')}
        </p>
        <form
          role="search"
          method="get"
          action={`${channel}${prefix}/search`}
          className="site-search"
        >
          <label htmlFor="not-found-q">{t('searchThisSite')}</label>
          <input id="not-found-q" name="q" type="search" maxLength={120} />
          <button type="submit">{t('search')}</button>
        </form>
        <nav aria-label={t('suggestedPages')}>
          <Link href="/">{t('home')}</Link>
          {(
            navigation as {
              primary?: { id?: string; label: string; url?: string | null }[]
            } | null
          )?.primary?.map(
            (l) =>
              l.url && (
                <Link key={l.id || l.url} href={l.url}>
                  {l.label}
                </Link>
              ),
          )}
        </nav>
      </section>
    </PageFrame>
  )
}
