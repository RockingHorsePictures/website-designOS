import type { Config, Field } from 'payload'
import { describe, expect, it } from 'vitest'
import { labelRows, rowLabels, rowText } from '../../src/cms/row-labels'

type Labelled = { admin?: { components?: { RowLabel?: { clientProps?: { singular: string } } } } }
const rowLabel = (field: unknown) => (field as Labelled).admin?.components?.RowLabel

describe('row labels on every list', () => {
  it('give each array a row label with a singular name, nested ones too', () => {
    const [credits, tabs] = labelRows([
      { name: 'credits', type: 'array', fields: [{ name: 'contribution', type: 'text' }] },
      {
        type: 'tabs',
        tabs: [
          {
            label: 'More',
            fields: [
              {
                name: 'capabilities',
                type: 'array',
                fields: [{ name: 'referenceURLs', type: 'array', fields: [] }],
              },
            ],
          },
        ],
      },
    ] as Field[])
    expect(rowLabel(credits)?.clientProps?.singular).toBe('Credit')
    const capabilities = (tabs as { tabs: { fields: Field[] }[] }).tabs[0].fields[0]
    expect(rowLabel(capabilities)?.clientProps?.singular).toBe('Capability')
    const nested = (capabilities as { fields: Field[] }).fields[0]
    expect(rowLabel(nested)?.clientProps?.singular).toBe('Reference URL')
  })
  it('keep an array’s own row label', () => {
    const own = '/src/site/MyLabel#MyLabel'
    const [field] = labelRows([
      { name: 'items', type: 'array', fields: [], admin: { components: { RowLabel: own } } },
    ] as Field[])
    expect(rowLabel(field)).toBe(own)
  })
  it('name rows after their own text', () => {
    expect(rowText({ label: ' Our work ', url: '/work' })).toBe('Our work')
    expect(rowText({ question: 'How long does it take?' })).toBe('How long does it take?')
    expect(rowText({ person: 3, contribution: '' })).toBe('')
  })
  it('reach collections and globals', () => {
    const list = { name: 'links', type: 'array', fields: [] } as Field
    const out = rowLabels({
      collections: [{ slug: 'pages', fields: [list] }],
      globals: [{ slug: 'navigation', fields: [list] }],
    } as unknown as Config)
    expect(rowLabel(out.collections?.[0].fields[0])?.clientProps?.singular).toBe('Link')
    expect(rowLabel(out.globals?.[0].fields[0])?.clientProps?.singular).toBe('Link')
  })
})
