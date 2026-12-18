import type { CollectionConfig, GlobalConfig } from 'payload'
import { authenticated } from '../access'

export const Releases: CollectionConfig = {
  slug: 'site-releases',
  admin: {
    group: 'Publishing',
    useAsTitle: 'label',
    description: 'Immutable whole-site snapshots. Use the publishing controls on Overview.',
  },
  access: { read: authenticated, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'label', type: 'text', required: true },
    { name: 'formatVersion', type: 'number', required: true, defaultValue: 1 },
    { name: 'snapshot', type: 'json', required: true, admin: { hidden: true } },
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
