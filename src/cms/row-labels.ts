import type { Config, Field } from 'payload'

// Every list (array field) in the admin names its rows after their content — "Our work",
// "How long does it take?" — instead of "Row 01". Applied to all collections and globals,
// including a site's own (src/site), unless an array sets its own RowLabel.
const words = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
const singularOf = (name: string) => {
  const text = words(name)
    .replace(/\burls\b/, 'URLs')
    .replace(/ies$/, 'y')
    .replace(/([^s])s$/, '$1')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function labelRows(fields: Field[]): Field[] {
  return fields.map((field) => {
    if (field.type === 'array') {
      const singular =
        typeof field.labels?.singular === 'string' ? field.labels.singular : singularOf(field.name)
      const components = field.admin?.components
      return {
        ...field,
        fields: labelRows(field.fields),
        admin: {
          ...field.admin,
          components: {
            ...components,
            RowLabel: components?.RowLabel ?? {
              path: '/src/editor/RowLabel#RowLabel',
              clientProps: { singular },
            },
          },
        },
      }
    }
    if (field.type === 'tabs')
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({ ...tab, fields: labelRows(tab.fields) })),
      }
    if (field.type === 'blocks')
      return {
        ...field,
        blocks: field.blocks.map((block) => ({ ...block, fields: labelRows(block.fields) })),
      }
    if ('fields' in field && Array.isArray(field.fields))
      return { ...field, fields: labelRows(field.fields) } as Field
    return field
  })
}

export const rowLabels = (config: Config): Config => ({
  ...config,
  collections: config.collections?.map((c) => ({ ...c, fields: labelRows(c.fields) })),
  globals: config.globals?.map((g) => ({ ...g, fields: labelRows(g.fields) })),
})

// The text a row is named after: its label, question, title… (whichever it has).
const textKeys = ['label', 'title', 'question', 'statement', 'contribution', 'name', 'url', 'value']
export function rowText(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const row = data as Record<string, unknown>
  for (const key of textKeys) {
    const value = row[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}
