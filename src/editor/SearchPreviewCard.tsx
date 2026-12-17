'use client'
import { useFormFields } from '@payloadcms/ui'
import type { ContentCollection } from '../lib/urls'
import {
  clip,
  displayURL,
  searchDescription,
  searchLengths,
  searchTitle,
} from '../lib/search/snippet'

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export function SearchPreviewCard({
  collection,
  company,
  siteDescription,
  origin,
}: {
  collection: ContentCollection
  company: string
  siteDescription: string
  origin: string
}) {
  const fields = useFormFields(([all]) => ({
    title: text(all.title?.value),
    slug: text(all.slug?.value),
    // A nested page's saved path (src/lib/page-paths.ts); the typed slug replaces its last part.
    path: text(all.path?.value),
    summary: text(all.summary?.value),
    seoTitle: text(all['seo.title']?.value),
    seoDescription: text(all['seo.description']?.value),
    noindex: Boolean(all['seo.noindex']?.value),
    locked: all.visibility?.value === 'password',
  }))
  const title = searchTitle({
    seoTitle: fields.seoTitle,
    title: fields.title,
    slug: fields.slug,
    collection,
    company,
  })
  const description = searchDescription({
    seoDescription: fields.seoDescription,
    summary: fields.summary,
    siteDescription,
    locked: fields.locked,
  })
  return (
    <section className="dos-serp" aria-labelledby="dos-serp-title">
      <h3 id="dos-serp-title">Search result preview</h3>
      {fields.noindex ? (
        <p className="dos-serp__note">
          Hidden from search engines: this page won’t appear in results.
        </p>
      ) : null}
      <div className="dos-serp__card">
        <p className="dos-serp__site">
          <span className="dos-serp__name">{company || new URL(origin).host}</span>
          <span className="dos-serp__url">
            {displayURL(
              origin,
              collection,
              fields.path.includes('/') && fields.slug
                ? fields.path.replace(/[^/]+$/, fields.slug)
                : fields.slug,
            )}
          </span>
        </p>
        <p className="dos-serp__title">
          {title ? clip(title, searchLengths.title.max) : 'Add a title'}
        </p>
        <p className="dos-serp__description">
          {description
            ? clip(description, searchLengths.description.max)
            : 'Add a summary or a search description: search engines otherwise pick text from the page.'}
        </p>
      </div>
      <p className="dos-serp__note">
        An approximation: search engines may shorten or rewrite titles and descriptions.
      </p>
    </section>
  )
}
