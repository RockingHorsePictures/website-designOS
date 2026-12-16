import { describe, expect, it } from 'vitest'
import type { Field } from 'payload'
import { describeChanges } from '../../src/lib/activity'

const fields = [
  { name: 'title', type: 'text', label: 'Title' },
  { name: 'pagePassword', type: 'text' },
  { name: 'status', type: 'select', options: [{ label: 'In review', value: 'review' }, 'done'] },
  { name: 'image', type: 'upload', relationTo: 'media' },
  { name: 'body', type: 'richText' },
  {
    type: 'tabs',
    tabs: [
      {
        label: 'Content',
        fields: [
          { name: 'composition', type: 'json' },
          { name: 'links', type: 'array', fields: [{ name: 'label', type: 'text' }] },
          { name: 'seo', type: 'group', fields: [{ name: 'metaTitle', type: 'text' }] },
        ],
      },
    ],
  },
] as Field[]
const rich = (text: string) => ({
  root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] },
})
const page = (patch: Record<string, unknown> = {}) => ({
  id: 3,
  title: 'About',
  updatedAt: '2026-12-16T10:00:00.000Z',
  status: 'review',
  image: 12,
  body: rich('We make films.'),
  composition: {
    root: { props: {} },
    content: [
      { type: 'Hero', props: { id: 'h1', heading: 'Hello', image: 4 } },
      { type: 'Text', props: { id: 't1', body: 'First' } },
    ],
  },
  links: [{ id: 'a', label: 'Home' }],
  seo: { metaTitle: 'About us' },
  protection: {},
  ...patch,
})

describe('activity log changes', () => {
  it('lists each changed field with readable before and after values', () => {
    const changes = describeChanges(
      fields,
      page(),
      page({
        title: 'About us',
        updatedAt: 'later',
        status: 'done',
        image: 13,
        body: rich('We make documentaries.'),
        links: [{ id: 'a', label: 'Start' }],
        seo: { metaTitle: 'About' },
      }),
    )
    expect(changes).toEqual([
      { field: 'Title', before: 'About', after: 'About us' },
      { field: 'Status', before: 'In review', after: 'done' },
      { field: 'Image', before: '#12', after: '#13' },
      { field: 'Body', before: 'We make films.', after: 'We make documentaries.' },
      { field: 'Links › 1 › Label', before: 'Home', after: 'Start' },
      { field: 'Seo › Meta title', before: 'About us', after: 'About' },
    ])
  })

  it('names page sections, follows them by id and lists added or removed ones once', () => {
    const before = page()
    const after = page({
      composition: {
        root: { props: {} },
        content: [
          { type: 'Hero', props: { id: 'h1', heading: 'Welcome', image: 4 } },
          { type: 'Quote', props: { id: 'q1', quote: 'Great', author: 'Ana' } },
        ],
      },
    })
    const changes = describeChanges(fields, before, after)
    expect(changes.map((c) => c.field)).toEqual([
      expect.stringMatching(/^Composition › .*“Welcome”.* › Heading$/),
      expect.stringMatching(/^Composition › .*section$/),
      expect.stringMatching(/^Composition › .*section$/),
    ])
    expect(changes[0]).toMatchObject({ before: 'Hello', after: 'Welcome' })
    expect(changes.slice(1).map((c) => [c.before, c.after])).toEqual([
      [undefined, 'Section'],
      ['Section', undefined],
    ])
  })

  it('never shows password values, and names approvals and locks', () => {
    const changes = describeChanges(
      fields,
      page({ pagePassword: 'hash-one' }),
      page({
        pagePassword: 'hash-two',
        protection: {
          title: { state: 'locked', by: 'ana@example.test' },
          'section:h1': { state: 'approved' },
        },
      }),
    )
    expect(changes).toEqual([
      { field: 'Page password', hidden: true },
      { field: 'Approvals & locks › Title', after: 'Locked' },
      { field: expect.stringMatching(/^Approvals & locks › .*“Hello”/), after: 'Approved' },
    ])
    expect(JSON.stringify(changes)).not.toContain('hash')
  })

  it('records nothing when only record-keeping changed', () => {
    expect(describeChanges(fields, page(), page({ updatedAt: 'later', _status: 'draft' }))).toEqual(
      [],
    )
  })
})
