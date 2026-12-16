import 'server-only'
import { cache } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import { draftMode, headers } from 'next/headers'
import { siteCMS, siteView } from './site'
import type { ContentCollection } from './urls'

export const cms = () => getPayload({ config })
export const currentUser = cache(async () => {
  const payload = await cms()
  return (await payload.auth({ headers: await headers() })).user
})
// The signed-in person previewing workspace drafts; null on Live and Preview, which never read
// the request for it.
export const previewUser = cache(async () =>
  (await siteView()) === 'workspace' && (await draftMode()).isEnabled ? currentUser() : null,
)
export const findContent = cache(async (collection: ContentCollection, slug: string) => {
  const payload = await siteCMS()
  const user = await previewUser()
  const result = await payload.find({
    collection,
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 2,
    draft: Boolean(user),
    overrideAccess: false,
    user,
  })
  return result.docs[0] || null
})
