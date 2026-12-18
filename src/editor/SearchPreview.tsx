import type { UIFieldServerComponent } from 'payload'
import { siteOrigin } from '../lib/urls'
import { SearchPreviewCard } from './SearchPreviewCard'

// A search-result preview under the search fields. The site's name, description and address come
// from the server; the page's own fields are read live from the form (SearchPreviewCard).
export const SearchPreview: UIFieldServerComponent = async ({ payload, collectionSlug }) => {
  const settings = await payload
    .findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true })
    .catch(() => null)
  return (
    <SearchPreviewCard
      collection={collectionSlug as never}
      company={settings?.companyName || ''}
      siteDescription={settings?.description || ''}
      origin={siteOrigin()}
    />
  )
}
