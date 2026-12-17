import type { CollectionConfig, CollectionSlug, Field } from 'payload'
import { authenticated, signOffField, publishedOrAuthenticated } from '../access'
import { contentPath, safeLink, validSlug, type ContentCollection } from '../../lib/urls'
import { previewWidths } from '../../design-system/tokens'
import { slugify, uniqueSlug } from '../../lib/slugs'
import { beforePublish, afterContentChange, afterContentDelete } from '../hooks/publishing'

export const linkURLHelp =
  'Choose a page, or enter a path (/about), a section (#team), an https link, mailto: or tel:.'
// A link's address: typed, or chosen from the site's pages (src/editor/LinkURLField.tsx).
export const linkURL = (required = true): Field => ({
  name: 'url',
  label: 'Link to',
  type: 'text',
  required,
  validate: (value: unknown) =>
    (!required && (value === '' || value == null)) ||
    (typeof value === 'string' && safeLink(value)) ||
    linkURLHelp,
  admin: { components: { Field: '/src/editor/LinkURLField#LinkURLField' } },
})
export const newTab: Field = {
  name: 'newTab',
  label: 'Open in a new tab',
  type: 'checkbox',
  admin: { description: 'For links to other websites or documents. Most links should not.' },
}
export const linkFields: Field[] = [
  { name: 'label', type: 'text', required: true, localized: true },
  linkURL(),
  newTab,
]
export const searchFields: Field = {
  name: 'seo',
  label: 'Search & sharing',
  type: 'group',
  fields: [
    {
      name: 'title',
      label: 'Search title',
      type: 'text',
      localized: true,
      admin: {
        description: 'Defaults to the page title and company name.',
        components: { Field: '/src/editor/SearchLengthField#SearchTitleField' },
      },
    },
    {
      name: 'description',
      label: 'Search description',
      type: 'textarea',
      maxLength: 320,
      localized: true,
      admin: {
        description: 'Defaults to the summary.',
        components: { Field: '/src/editor/SearchLengthField#SearchDescriptionField' },
      },
    },
    {
      name: 'searchPreview',
      type: 'ui',
      admin: { components: { Field: '/src/editor/SearchPreview#SearchPreview' } },
    },
    {
      name: 'canonical',
      label: 'Canonical URL override',
      type: 'text',
      validate: (v: unknown) =>
        !v ||
        (typeof v === 'string' && /^https?:\/\/[^\s]+$/.test(v)) ||
        'Use an absolute http(s) URL.',
    },
    { name: 'noindex', label: 'Hide from search engines', type: 'checkbox', defaultValue: false },
    {
      name: 'socialTitle',
      label: 'Title when shared',
      type: 'text',
      localized: true,
      admin: { description: 'On social media and in messages. Defaults to the search title.' },
    },
    {
      name: 'socialDescription',
      label: 'Description when shared',
      type: 'textarea',
      localized: true,
      admin: { description: 'Defaults to the search description.' },
    },
    {
      name: 'socialImage',
      label: 'Image when shared',
      type: 'upload',
      relationTo: 'media',
      admin: { description: 'Defaults to the hero image, then the site’s sharing image.' },
    },
    { name: 'topic', label: 'Primary topic', type: 'text', localized: true },
    {
      name: 'intent',
      label: 'What should this page help the visitor do?',
      type: 'text',
      localized: true,
    },
    {
      name: 'questions',
      label: 'Questions this page answers',
      type: 'array',
      localized: true,
      labels: { singular: 'Question', plural: 'Questions' },
      fields: [{ name: 'question', type: 'text', required: true }],
    },
  ],
}
export const imageFields = (name = 'heroMedia'): Field => ({
  name,
  type: 'group',
  label: name === 'heroMedia' ? 'Hero image' : name,
  fields: [
    { name: 'image', type: 'upload', relationTo: 'media' },
    {
      name: 'altOverride',
      label: 'Description for this use (optional)',
      type: 'text',
      localized: true,
    },
    {
      name: 'decorative',
      type: 'checkbox',
      label: 'Decorative in this context',
      defaultValue: false,
    },
  ],
})
export const videoFields: Field = {
  name: 'video',
  type: 'group',
  fields: [
    {
      name: 'vimeoId',
      type: 'text',
      label: 'Vimeo video ID',
      validate: (v: unknown) =>
        !v || (typeof v === 'string' && /^\d+$/.test(v)) || 'Enter the numeric Vimeo ID.',
    },
    { name: 'title', type: 'text', localized: true },
    { name: 'description', type: 'textarea', localized: true },
    { name: 'poster', type: 'upload', relationTo: 'media' },
    { name: 'uploadDate', type: 'date' },
    {
      name: 'transcript',
      type: 'textarea',
      label: 'Transcript / accessible alternative',
      localized: true,
    },
  ],
}
// On edit screens: where this page is in Preview and on Live, and a link to the composer. In
// lists: a "Changed since Live" badge (src/editor/PageStatus.tsx). Stores nothing.
export const siteStatusField: Field = {
  name: 'siteStatus',
  type: 'ui',
  label: 'Live',
  admin: {
    position: 'sidebar',
    components: {
      Field: '/src/editor/PageStatus#PageLinks',
      Cell: '/src/editor/PageStatus#ChangedCell',
    },
  },
}
// The web address. Left empty, it is made from the title (or, for people, the name) (and follows the title as it is typed
// on a new record, src/editor/SlugField.tsx); Duplicate gives the copy the next free address.
export const slugFieldFrom = (source: 'title' | 'name'): Field => ({
  name: 'slug',
  label: 'Web address',
  type: 'text',
  required: true,
  unique: true,
  index: true,
  admin: {
    description: `Made from the ${source} unless you change it. Lowercase letters, numbers and hyphens.`,
    components: { Field: { path: '/src/editor/SlugField#SlugField', clientProps: { source } } },
  },
  // Empty is allowed here because the hook below fills it in before saving.
  validate: (v: unknown) =>
    v === undefined || v === null || v === '' || validSlug(v)
      ? true
      : 'Use lowercase letters, numbers and single hyphens.',
  hooks: {
    beforeValidate: [
      async ({ value, data, req, collection, originalDoc }) => {
        if (typeof value === 'string' && value.trim()) return value.trim()
        if (!collection) return value
        const title = data?.[source] ?? originalDoc?.[source]
        return uniqueSlug(
          req,
          collection.slug as CollectionSlug,
          slugify(typeof title === 'string' ? title : ''),
          originalDoc?.id,
        )
      },
    ],
    beforeDuplicate: [
      ({ value, req, collection }) =>
        collection && typeof value === 'string'
          ? uniqueSlug(
              req,
              collection.slug as CollectionSlug,
              `${value.replace(/-copy(-\d+)?$/, '')}-copy`,
            )
          : undefined,
    ],
  },
})
export const slugField = slugFieldFrom('title')
export const baseFields: Field[] = [
  siteStatusField,
  {
    name: 'includeInSite',
    label: 'Include in site releases',
    type: 'checkbox',
    defaultValue: true,
    admin: {
      position: 'sidebar',
      description:
        'Turn off to exclude this page from the next whole-site Preview. Existing Live releases stay unchanged.',
    },
  },
  { name: 'title', type: 'text', required: true, localized: true },
  slugField,
  { name: 'summary', type: 'textarea', required: true, localized: true },
  {
    name: 'demo',
    type: 'checkbox',
    defaultValue: false,
    // Set by the starter content only; owners remove demo content from Overview, so the flag
    // itself is not shown.
    admin: { hidden: true },
  },
  { name: 'publishedAt', type: 'date', admin: { position: 'sidebar', readOnly: true } },
]
export const evidenceFields: Field[] = [
  {
    name: 'evidence',
    type: 'relationship',
    relationTo: 'approved-facts',
    hasMany: true,
    label: 'Supporting facts',
    filterOptions: { verification: { equals: 'verified' } },
  },
  {
    name: 'aiAssisted',
    type: 'checkbox',
    label: 'Includes AI-assisted claims',
    defaultValue: false,
  },
  {
    name: 'claimsReviewed',
    type: 'checkbox',
    label: 'A person has checked factual claims',
    defaultValue: false,
    access: { create: signOffField, update: signOffField },
  },
  // A person's review, shown to visitors ("Reviewed by … on …") and to search engines
  // (lastReviewed, reviewedBy). Only people who can sign off set it, never AI; an AI or
  // contributor change to the content clears it (src/cms/approvals.ts).
  {
    type: 'row',
    fields: [
      {
        name: 'lastReviewed',
        label: 'Reviewed on',
        type: 'date',
        access: { create: signOffField, update: signOffField },
        admin: { width: '50%', date: { pickerAppearance: 'dayOnly', displayFormat: 'd MMM yyyy' } },
      },
      {
        name: 'reviewedBy',
        label: 'Reviewed by',
        type: 'relationship',
        relationTo: 'team-members',
        access: { create: signOffField, update: signOffField },
        admin: { width: '50%', description: 'The person, from Team, who checked this content.' },
      },
    ],
  },
]
export function editorialConfig(
  slug: ContentCollection,
): Pick<CollectionConfig, 'access' | 'versions' | 'admin' | 'hooks' | 'disableBulkEdit'> {
  return {
    // Payload's bulk edit comes with bulk Publish and Unpublish, the split the one Save removes.
    disableBulkEdit: true,
    access: {
      read: publishedOrAuthenticated,
      create: authenticated,
      update: authenticated,
      delete: authenticated,
    },
    versions: { drafts: { schedulePublish: { timeFormat: 'HH:mm' } }, maxPerDoc: 30 },
    admin: {
      useAsTitle: 'title',
      description:
        'Save edits here. Save to Preview, then Publish to Live, in the bar at the top release the whole site.',
      group: 'Website',
      defaultColumns: ['title', 'siteStatus', 'updatedAt'],
      // One Save (src/editor/SaveButton.tsx): no draft/publish split, status label or scheduling.
      components: {
        edit: {
          PublishButton: '/src/editor/SaveButton#SaveButton',
          SaveDraftButton: '/src/editor/SaveButton#Hidden',
          UnpublishButton: '/src/editor/SaveButton#Hidden',
          Status: '/src/editor/SaveButton#Hidden',
        },
      },
      preview: (data) => `/api/preview?collection=${slug}&id=${data.id}`,
      livePreview: {
        url: ({ data }) => `/api/preview?collection=${slug}&id=${data.id}`,
        breakpoints: previewWidths,
      },
    },
    hooks: {
      beforeChange: [beforePublish],
      afterChange: [afterContentChange],
      afterDelete: [afterContentDelete],
    },
  }
}
export { contentPath }
