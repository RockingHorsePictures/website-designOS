import { describe, expect, it } from 'vitest'
import { references, type LexicalNode } from '../../src/lib/rich-text'

const text = (value: string): LexicalNode => ({ type: 'text', text: value }) as LexicalNode
describe('rich text references', () => {
  it('finds images and internal links at any depth, by ID or populated document', () => {
    const root: LexicalNode = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            text('See '),
            {
              type: 'link',
              fields: { linkType: 'internal', doc: { relationTo: 'pages', value: 4 } },
              children: [text('about')],
            },
            {
              type: 'link',
              fields: { linkType: 'custom', url: 'https://example.com' },
              children: [text('elsewhere')],
            },
          ],
        },
        { type: 'upload', relationTo: 'media', value: 9 },
        { type: 'upload', relationTo: 'media', value: { id: 10, url: '/x.png' } },
        // Only media and the site's content collections are looked up.
        { type: 'upload', relationTo: 'font-files', value: 3 },
        { type: 'relationship', relationTo: 'services', value: { id: 2 } },
        { type: 'relationship', relationTo: 'users', value: 1 },
        {
          type: 'list',
          children: [
            {
              type: 'listitem',
              children: [
                {
                  type: 'link',
                  fields: { linkType: 'internal', doc: { relationTo: 'posts', value: 7 } },
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    }
    const { media, targets } = references(root)
    expect([...media]).toEqual(['9', '10'])
    expect([...targets.values()]).toEqual([
      { collection: 'pages', id: '4' },
      { collection: 'services', id: '2' },
      { collection: 'posts', id: '7' },
    ])
  })
  it('ignores internal links without a target', () => {
    const { targets } = references({
      type: 'root',
      children: [{ type: 'link', fields: { linkType: 'internal', doc: null }, children: [] }],
    })
    expect(targets.size).toBe(0)
  })
})
