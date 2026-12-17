import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import {
  enterSite,
  siteCMS,
  siteView,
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
  serializeSchema,
} from '@/lib/search/metadata'
import { listingOrder, querySort, sortDocs } from '@/lib/ordering'
import { absoluteURL, contentCollections, type ContentCollection } from '@/lib/urls'
import { defaultLocale, localePath, sitePrefix } from '@/lib/locales'
import { searchDocuments } from '@/lib/site-search'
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
const resolve = (path: string[]): [ContentCollection, string] | null =>
  path.length === 1
    ? ['pages', path[0]]
    : path.length === 2 && nested[path[0]]
      ? [nested[path[0]], path[1]]
      : null
type PathRoute = Route<{ path: string[] }>
export async function contentMetadata({ params }: PathRoute): Promise<Metadata> {
  const route = await params
  enterSite(route, `/${route.path.join('/')}`)
  const found = resolve(route.path)
  const doc = found && (await findContent(...found))
  return doc
    ? metadataFor(
        doc,
        found![0],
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
  const found = resolve(route.path)
  const doc = found && (await findContent(...found))
  const payload = await siteCMS()
  if (!doc) {
    const { docs } = await payload.find({
      collection: 'redirects',
      where: { from: { equals: path } },
      limit: 1,
    })
    if (docs[0]) {
      const view = await siteView()
      const prefix =
        view === 'preview' ? '/preview' : view === 'workspace' ? '/workspace-preview' : ''
      permanentRedirect(`${prefix}${localePath(docs[0].to, await siteLocale())}`)
    }
    notFound()
  }
  return (
    <PageFrame path={path}>
      <ContentView
        doc={doc}
        collection={found![0]}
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
    (await blogPosts(found.id)).length,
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
              name: p.name,
              jobTitle: p.role,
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
              <h2>{p.name}</h2>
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

// Search: always rendered per request (it reads the query).
export async function searchMetadata({ params }: Route): Promise<Metadata> {
  enterSite(await params, '/search')
  return { title: (await siteText()).t('search'), robots: { index: false, follow: true } }
}
export async function SearchPage({ params, searchParams }: Route & Query<{ q?: string }>) {
  enterSite(await params, '/search')
  await requireLocale()
  const q = String((await searchParams)?.q || '').slice(0, 120)
  const payload = await siteCMS()
  const user = await previewUser()
  const docs = q
    ? (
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
    : []
  const hits = searchDocuments(q, docs)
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
