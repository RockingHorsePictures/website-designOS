import { SiteLink as Link } from '@/components/site/SiteLink'
import { SiteRichText } from './SiteRichText'
import { readComposition } from '@/editor/registry/diagnose'
import { allSections, shownSections, type Composition } from '@/editor/registry/schema'
import { renderTime } from '@/lib/schedule'
import { citedFactIds, type PublicFact } from '@/lib/public-facts'
import { cookies, headers } from 'next/headers'
import type { ReactNode } from 'react'
import { freshnessOf } from '@/lib/freshness'
import { SiteScripts } from './SiteChrome'
import { consentItems } from '@/lib/consent'
import { pageScripts } from '@/lib/site-scripts'
import type { Page, CaseStudy, Service, Post, SiteSetting, TeamMember } from '@/payload-types'
import { accessCookie, hasPageAccess } from '@/lib/page-access'
import { isCachedRender, siteCMS, siteFacts, siteLocale, siteText, siteView } from '@/lib/site'
import { previewUser } from '@/lib/cms'
import { dateFormatter, logSkippedSections, Sections } from './Sections'
import { collectionIndex, schemaFor, schemaMediaIds, serializeSchema } from '@/lib/search/metadata'
import { organisationDetails } from '@/lib/search/organisation'
import { type ContentCollection } from '@/lib/urls'
import { localePath } from '@/lib/locales'

import { ContentImage } from './ContentImage'
import { adjacentPosts, suggestedPosts } from './Blog'
import { readingMinutes } from '@/lib/reading-time'
import { ancestorSlugs, docPath } from '@/lib/page-paths'
export { ContentImage }

// The pages above a nested page, top first, as the version shown has them.
async function pageTrail(doc: { path?: unknown }) {
  const slugs = ancestorSlugs(typeof doc.path === 'string' ? doc.path : '')
  if (!slugs.length) return []
  const user = await previewUser()
  const { docs } = await (
    await siteCMS()
  ).find({
    collection: 'pages',
    where: { slug: { in: slugs } },
    limit: slugs.length,
    depth: 0,
    draft: Boolean(user),
    overrideAccess: false,
    user,
  })
  const titles = new Map(docs.map((d) => [d.slug, d.title]))
  return slugs.map((slug, i) => ({
    name: titles.get(slug) || slug,
    path: `/${slugs.slice(0, i + 1).join('/')}`,
  }))
}
// The addresses of the images the page's structured data names: video posters and its lead image.
async function schemaMedia(composition: Composition | null) {
  const ids = schemaMediaIds(composition)
  if (!ids.length) return {}
  const user = await previewUser()
  const { docs } = await (
    await siteCMS()
  ).find({
    collection: 'media',
    where: { id: { in: ids } },
    limit: ids.length,
    depth: 0,
    overrideAccess: false,
    user,
  })
  return Object.fromEntries(docs.flatMap((d) => (d.url ? [[d.id, d.url]] : [])))
}
// The facts the page's Citation and Sources sections show, as released (src/lib/public-facts.ts).
async function pageCitations(composition: Composition | null) {
  const ids = citedFactIds(allSections(shownSections(composition?.content ?? [], renderTime())))
  if (!ids.length) return []
  const facts = new Map((await siteFacts()).map((f) => [f.id, f]))
  return ids.map((id) => facts.get(id)).filter((f): f is PublicFact => !!f)
}
// A translated phrase with one part (marked \u0000) replaced by an element, such as a link.
function withPart(text: string, part: ReactNode) {
  const [before, after = ''] = text.split('\u0000')
  return (
    <>
      {before}
      {part}
      {after}
    </>
  )
}
export async function ContentView({
  doc,
  collection,
  settings,
}: {
  doc: Page | CaseStudy | Service | Post
  collection: ContentCollection
  settings: SiteSetting
}) {
  const path = docPath(collection, doc)
  const { t } = await siteText()
  // Password-protected pages show only a sign-in form until the visitor enters the password.
  if ('visibility' in doc && doc.visibility === 'password' && (await siteView()) !== 'workspace') {
    // A cached page always shows the form: visitors who have entered a password carry a cookie,
    // and the proxy renders their pages per request instead (src/proxy.ts).
    const granted =
      !isCachedRender() &&
      hasPageAccess(doc as never, (await cookies()).get(accessCookie(doc.id))?.value)
    // The full address (Preview channel and language included), for browsers that send no
    // Referer (src/lib/page-access.ts pageAccessReturn).
    const view = await siteView()
    const back = (view === 'preview' ? '/preview' : '') + localePath(path, await siteLocale())
    if (!granted)
      return (
        <article className="page-locked">
          <h1>{doc.title}</h1>
          <p>{t('protectedPage')}</p>
          <form method="post" action="/api/page-access" className="site-form">
            <input type="hidden" name="id" value={doc.id} />
            <input type="hidden" name="back" value={back} />
            <p>
              <label htmlFor="page-password">{t('password')}</label>
              <input
                id="page-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
              />
            </p>
            <button type="submit">{t('continue')}</button>
          </form>
        </article>
      )
  }
  // Sections that fit their rules are shown even when another one doesn't; never a blank page.
  const read = 'composition' in doc && doc.composition ? readComposition(doc.composition) : null
  if (read?.skipped.length) logSkippedSections(`${collection} #${doc.id}`, read.skipped)
  const composition = read?.composition ?? null
  const hideHeader = composition?.root.props?.pageHeader === 'hidden'
  const index = collectionIndex[collection]
  const formatDate = dateFormatter(await siteLocale())
  const post = collection === 'posts' ? (doc as Post) : null
  const postDate = post ? post.date || post.publishedAt || post.createdAt : null
  const minutes = post ? readingMinutes(post.body) : 0
  const trail = collection === 'pages' ? await pageTrail(doc as Page) : []
  const authors = (post?.authors ?? []).filter((a): a is TeamMember => typeof a === 'object' && !!a)
  const freshness = freshnessOf(doc as unknown as Record<string, unknown>, collection, postDate)
  const [neighbours, suggested] = post
    ? await Promise.all([adjacentPosts(post.id), suggestedPosts(post)])
    : [null, []]
  // Script slots chosen for this page (src/lib/site-scripts.ts); not in workspace previews.
  const scripts =
    collection === 'pages' && (await siteView()) !== 'workspace'
      ? pageScripts(settings, doc.id)
      : []
  const nonce = scripts.length && !isCachedRender() ? (await headers()).get('x-nonce') : null
  return (
    <article>
      {doc.slug !== 'home' && (
        <nav aria-label={t('breadcrumb')} className="breadcrumb">
          <Link href="/">{t('home')}</Link>
          {index && (
            <>
              {' / '}
              <Link href={index.path}>{t(index.text)}</Link>
            </>
          )}
          {trail.map((step) => (
            <span key={step.path}>
              {' / '}
              <Link href={step.path}>{step.name}</Link>
            </span>
          ))}
          {' / '}
          <span aria-current="page">{doc.title}</span>
        </nav>
      )}
      {doc.demo && (
        <p className="notice">Demonstration content. This is not a proposed website design.</p>
      )}
      {!hideHeader && (
        <header className="page-header">
          <h1>{doc.title}</h1>
          <p>{doc.summary}</p>
          {post && (
            <p className="meta">
              {postDate && <time dateTime={postDate}>{formatDate(postDate)}</time>}
              {authors.length > 0 && (
                <>
                  {' · '}
                  {authors.map((a, i) => (
                    <span key={a.id}>
                      {i > 0 && ', '}
                      {/* Releases made before people had addresses carry no slug. */}
                      {a.slug ? <Link href={`/team/${a.slug}`}>{a.name}</Link> : a.name}
                    </span>
                  ))}
                </>
              )}
              {minutes > 0 && <> · {t('readingTime', { minutes })}</>}
            </p>
          )}
          <ContentImage asset={doc.heroMedia} preload />
        </header>
      )}
      {post?.body && <SiteRichText data={post.body} />}
      {post?.categories?.some((c) => typeof c === 'object') && (
        <p className="tags">
          {post.categories.flatMap((c) =>
            typeof c === 'object'
              ? [
                  <Link key={c.id} href={`/blog/category/${c.slug}`}>
                    {c.title}
                  </Link>,
                ]
              : [],
          )}
        </p>
      )}
      {post && authors.some((a) => a.bio) && (
        <section className="author-bios">
          <h2>{t(authors.length > 1 ? 'aboutAuthors' : 'aboutAuthor')}</h2>
          {authors.map((a) => (
            <div key={a.id} className="author-bio">
              <p className="author-bio__name">
                {a.slug ? <Link href={`/team/${a.slug}`}>{a.name}</Link> : a.name}
                {a.role && <span>{a.role}</span>}
              </p>
              {a.bio && <p>{a.bio}</p>}
            </div>
          ))}
        </section>
      )}
      {suggested.length > 0 && (
        <section className="related-posts">
          <h2>{t('relatedPosts')}</h2>
          <ul>
            {suggested.map((r) => (
              <li key={r.id}>
                <Link href={`/blog/${r.slug}`}>{r.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(neighbours?.newer || neighbours?.older) && (
        <nav aria-label={t('morePosts')} className="post-pager">
          {neighbours.newer && (
            <Link href={`/blog/${neighbours.newer.slug}`} rel="prev">
              <span>{t('newerPost')}</span> {neighbours.newer.title}
            </Link>
          )}
          {neighbours.older && (
            <Link href={`/blog/${neighbours.older.slug}`} rel="next">
              <span>{t('olderPost')}</span> {neighbours.older.title}
            </Link>
          )}
        </nav>
      )}
      {'client' in doc && typeof doc.client === 'object' && doc.client && (
        <p>Client: {doc.client.name}</p>
      )}
      {'narrative' in doc && doc.narrative && <SiteRichText data={doc.narrative} />}
      {'description' in doc && doc.description && <SiteRichText data={doc.description} />}
      {'capabilities' in doc && doc.capabilities?.length ? (
        <section>
          <h2>{t('capabilities')}</h2>
          <ul>
            {doc.capabilities.map((c) => (
              <li key={c.id}>
                <h3>{c.title}</h3>
                <p>{c.description}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {'gallery' in doc && doc.gallery?.map((g) => <ContentImage key={g.id} asset={g.asset} />)}
      {'results' in doc && doc.results && (
        <section>
          <h2>{t('results')}</h2>
          <p>{doc.results}</p>
        </section>
      )}
      {'video' in doc && doc.video?.vimeoId && (
        <section>
          <h2>{doc.video.title || t('video')}</h2>
          <p>{doc.video.description}</p>
          <iframe
            loading="lazy"
            title={doc.video.title || doc.title}
            src={`https://player.vimeo.com/video/${doc.video.vimeoId}?dnt=1`}
            allow="fullscreen; picture-in-picture"
            allowFullScreen
          />
          <p>{doc.video.transcript}</p>
        </section>
      )}
      {composition && (
        <Sections
          composition={composition}
          settings={settings}
          pagePath={path}
          leadImage={hideHeader || !doc.heroMedia?.image}
        />
      )}
      {'services' in doc && doc.services?.length ? (
        <section>
          <h2>{t('relatedServices')}</h2>
          <ul>
            {doc.services.map(
              (s) =>
                typeof s === 'object' && (
                  <li key={s.id}>
                    <Link href={`/services/${s.slug}`}>{s.title}</Link>
                  </li>
                ),
            )}
          </ul>
        </section>
      ) : null}
      {'caseStudies' in doc && doc.caseStudies?.length ? (
        <section>
          <h2>{t('relatedCaseStudies')}</h2>
          <ul>
            {doc.caseStudies.map(
              (s) =>
                typeof s === 'object' && (
                  <li key={s.id}>
                    <Link href={`/case-studies/${s.slug}`}>{s.title}</Link>
                  </li>
                ),
            )}
          </ul>
        </section>
      ) : null}
      {(freshness.updated || freshness.reviewed) && (
        <footer className="page-freshness">
          {freshness.updated && (
            <p>
              <time dateTime={freshness.updated}>
                {t('lastUpdated', { date: formatDate(freshness.updated) })}
              </time>
            </p>
          )}
          {freshness.reviewed && (
            <p>
              {withPart(
                t('reviewedBy', { name: '\u0000', date: formatDate(freshness.reviewed.date) }),
                freshness.reviewed.person.slug ? (
                  <Link href={`/team/${freshness.reviewed.person.slug}`}>
                    {freshness.reviewed.person.name}
                  </Link>
                ) : (
                  freshness.reviewed.person.name
                ),
              )}
            </p>
          )}
        </footer>
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeSchema(
            schemaFor(doc, collection, settings, composition, await siteLocale(), t, trail, {
              media: await schemaMedia(composition),
              citations: await pageCitations(composition),
              // The home page describes the organisation in full: its people and services.
              ...(collection === 'pages' && doc.slug === 'home'
                ? { organisation: await organisationDetails(settings) }
                : {}),
            }),
          ),
        }}
      />
      {scripts.length > 0 && (
        <SiteScripts scripts={scripts} items={consentItems(settings)} nonce={nonce || undefined} />
      )}
    </article>
  )
}
