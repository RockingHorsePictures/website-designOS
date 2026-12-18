import type { CollectionConfig, GlobalConfig } from 'payload'
import { authenticated } from '../access'

// Releases keep page-password hashes so the site can check protected pages. Only server code reads
// them: anything read through the API (people, the AI connection) has them removed.
type Body = { collections?: { pages?: Record<string, unknown>[] } }
export function withoutPagePasswords(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== 'object') return snapshot
  const strip = (body: Body | undefined) =>
    body?.collections?.pages
      ? {
          ...body,
          collections: {
            ...body.collections,
            pages: body.collections.pages.map((page) => {
              const copy = { ...page }
              delete copy.pagePassword
              return copy
            }),
          },
        }
      : body
  const value = snapshot as Body & { translations?: Record<string, Body> }
  return {
    ...strip(value),
    ...(value.translations && {
      translations: Object.fromEntries(
        Object.entries(value.translations).map(([locale, body]) => [locale, strip(body)]),
      ),
    }),
  }
}

export const Releases: CollectionConfig = {
  slug: 'site-releases',
  admin: {
    group: 'Publishing',
    useAsTitle: 'label',
    description:
      'Immutable whole-site snapshots. Save to Preview and Publish to Live are in the bar at the top.',
  },
  access: { read: authenticated, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'label', type: 'text', required: true },
    { name: 'formatVersion', type: 'number', required: true, defaultValue: 1 },
    // The Design OS version that made this release (src/lib/release-format.ts).
    { name: 'designosVersion', type: 'text', admin: { readOnly: true } },
    {
      name: 'snapshot',
      type: 'json',
      required: true,
      admin: { hidden: true },
      hooks: {
        afterRead: [
          ({ value, req }) => (req.payloadAPI === 'local' ? value : withoutPagePasswords(value)),
        ],
      },
    },
    { name: 'createdBy', type: 'text', required: true },
  ],
}
export const Publication: GlobalConfig = {
  slug: 'publication',
  admin: { hidden: true },
  access: { read: authenticated, update: () => false },
  fields: [
    { name: 'previewRelease', type: 'relationship', relationTo: 'site-releases' },
    { name: 'liveRelease', type: 'relationship', relationTo: 'site-releases' },
    { name: 'liveChangedAt', type: 'date' },
    { name: 'changedBy', type: 'text' },
    // Who may see /preview: signed-in people and share links (private), or anyone (public).
    // Managed on Overview (src/app/api/preview-access); see src/lib/preview-access.ts.
    {
      name: 'previewAccess',
      type: 'select',
      defaultValue: 'private',
      required: true,
      options: [
        { label: 'Private: signed-in people and share links', value: 'private' },
        { label: 'Public: anyone with the address', value: 'public' },
      ],
    },
    // Raised to revoke every share link at once.
    { name: 'previewShareEpoch', type: 'number', defaultValue: 0, required: true },
  ],
}
