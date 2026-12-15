import { describe, expect, it } from 'vitest'
import type { Field } from 'payload'
import { fieldRefs } from '../../src/lib/references'

const collections = [
  'media',
  'team-members',
  'forms',
  'blocks',
  'pages',
  'approved-facts',
  'services',
]
const refs = (field: Field, value: unknown) => [...fieldRefs(field, value, collections)].sort()

describe('fieldRefs: the records a field shows', () => {
  it('finds section media, chosen records, forms, reusable blocks and facts in a composition', () => {
    const composition = {
      root: { props: {} },
      content: [
        { type: 'Hero', props: { media: { image: 7, alt: '', decorative: true } } },
        { type: 'Team', props: { memberIds: [3, 4] } },
        { type: 'Form', props: { formId: 2 } },
        { type: 'GlobalBlock', props: { blockId: 9 } },
        { type: 'Stats', props: { items: [{ value: '20', label: 'years', factId: 11 }] } },
      ],
    }
    expect(refs({ name: 'composition', type: 'json' }, composition)).toEqual([
      'approved-facts:11',
      'blocks:9',
      'forms:2',
      'media:7',
      'team-members:3',
      'team-members:4',
    ])
  })
  it('ignores links, empty choices and string IDs such as video IDs', () => {
    const composition = {
      content: [
        {
          type: 'Hero',
          props: {
            primary: { href: '/about' },
            media: { image: null, alt: '', decorative: false },
          },
        },
        { type: 'Video', props: { videoId: 'dQw4w9WgXcQ' } },
        { type: 'Form', props: { formId: null } },
      ],
    }
    expect(refs({ name: 'composition', type: 'json' }, composition)).toEqual([])
  })
  it('follows upload, relationship and polymorphic fields, nested in groups and arrays', () => {
    expect(refs({ name: 'image', type: 'upload', relationTo: 'media' }, { id: 5 })).toEqual([
      'media:5',
    ])
    expect(
      refs(
        { name: 'related', type: 'relationship', relationTo: 'services', hasMany: true },
        [1, 2],
      ),
    ).toEqual(['services:1', 'services:2'])
    expect(
      refs(
        { name: 'doc', type: 'relationship', relationTo: ['pages', 'services'] },
        {
          relationTo: 'services',
          value: 8,
        },
      ),
    ).toEqual(['services:8'])
    expect(
      refs(
        {
          name: 'people',
          type: 'array',
          fields: [{ name: 'person', type: 'relationship', relationTo: 'team-members' }],
        },
        [{ person: 1 }, { person: { id: 2, name: 'B' } }],
      ),
    ).toEqual(['team-members:1', 'team-members:2'])
  })
  it('finds uploads and internal links in rich text', () => {
    const richText = {
      root: {
        children: [
          { type: 'upload', relationTo: 'media', value: 12 },
          { type: 'link', fields: { doc: { relationTo: 'pages', value: 4 } } },
        ],
      },
    }
    expect(refs({ name: 'body', type: 'richText' }, richText)).toEqual(['media:12', 'pages:4'])
  })
})
