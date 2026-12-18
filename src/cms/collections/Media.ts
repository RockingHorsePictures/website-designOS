import type { CollectionConfig } from 'payload'
import { authenticated, releasedAsset, staffField } from '../access'
import { mediaDescription } from '../hooks/media'
import { mediaPlaceholder } from '../hooks/placeholder'
import { assignObjectKey, objectKeyField } from '../fields/storage'

export const Media: CollectionConfig = {
  slug: 'media',
  admin: {
    group: 'Website',
    useAsTitle: 'filename',
    // Search finds images by their description and caption as well as the file name; the list
    // shows whether each has a description, with quick filters above it (MediaFilters).
    listSearchableFields: ['alt', 'caption', 'filename'],
    defaultColumns: ['filename', 'alt', 'altSource', 'updatedAt'],
    components: { beforeListTable: ['/src/editor/MediaFilters#MediaFilters'] },
  },
  // Organise the library into folders (Media → Browse by folder). Folders never change an image's
  // address or anything on the site.
  folders: true,
  access: {
    read: releasedAsset('media'),
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  upload: {
    staticDir: 'media',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    focalPoint: true,
    imageSizes: [
      { name: 'card', width: 640 },
      { name: 'large', width: 1600 },
      // The sharing image (Open Graph and X): cropped to 1200×630 around the focal point. Images
      // smaller than that have none, and share their original.
      { name: 'social', width: 1200, height: 630 },
    ],
  },
  hooks: { beforeChange: [assignObjectKey, mediaDescription, mediaPlaceholder] },
  fields: [
    objectKeyField,
    { name: 'alt', type: 'text', label: 'Image description', localized: true },
    { name: 'decorative', type: 'checkbox', defaultValue: false },
    { name: 'caption', type: 'text', localized: true },
    {
      name: 'context',
      type: 'textarea',
      access: { read: staffField },
      label: 'How is this image used?',
      admin: {
        description:
          'Provide the page title, nearby copy and purpose to help draft an accurate description.',
      },
    },
    {
      name: 'altSource',
      type: 'select',
      access: { read: staffField },
      label: 'Description source',
      options: [
        { label: 'Written or confirmed by a person', value: 'manual' },
        { label: 'Written by AI: check it', value: 'ai-draft' },
        { label: 'Decorative (no description)', value: 'decorative' },
        { label: 'Needs a description', value: 'needs-review' },
      ],
      defaultValue: 'needs-review',
      admin: { readOnly: true },
    },
    {
      name: 'descriptionActions',
      type: 'ui',
      admin: { components: { Field: '/src/editor/MediaActions#MediaActions' } },
    },
    { name: 'demo', type: 'checkbox', defaultValue: false, access: { read: staffField } },
    {
      // Set by the server from the file (src/cms/hooks/placeholder.ts).
      name: 'placeholder',
      type: 'text',
      admin: { hidden: true, readOnly: true, disableBulkEdit: true },
    },
  ],
}
