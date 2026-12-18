import type { CollectionConfig } from 'payload'

// Upgrade rehearsal fixture: a bespoke collection, added the way a site made from an earlier
// release adds one (its own file, listed in payload.config.ts).
export const Awards: CollectionConfig = {
  slug: 'awards',
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'year'] },
  access: { read: () => true },
  fields: [
    { name: 'title', type: 'text', required: true, localized: true },
    { name: 'year', type: 'number', required: true },
  ],
}
