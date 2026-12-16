import { describe, expect, it } from 'vitest'
import { allSectionFields, hiddenFields } from '../../src/editor/registry/config'
import { sectionTypes } from '../../src/editor/registry/schema'

const editorData = {
  projects: [],
  services: [],
  team: [],
  clients: [],
  media: [],
  facts: [],
  contact: {},
  posts: [],
  categories: [],
  forms: [],
  blocks: [],
}
type AnyField = {
  type?: string
  label?: string
  objectFields?: Record<string, AnyField>
  arrayFields?: Record<string, AnyField>
}
// Every composer field, nested ones included, with the key it is stored under.
function walk(fields: Record<string, AnyField>, path: string[] = []): [string, AnyField][] {
  return Object.entries(fields).flatMap(([key, field]) => [
    [[...path, key].join('.'), field] as [string, AnyField],
    ...walk(field.objectFields || {}, [...path, key]),
    ...walk(field.arrayFields || {}, [...path, key]),
  ])
}

describe('composer field labels', () => {
  // Editors see labels, not stored keys: "Width", never "width" or "mediaPosition".
  it('gives every field a human label', () => {
    const fields = allSectionFields(editorData as never)
    const missing = sectionTypes.flatMap((type) =>
      walk(fields[type] as Record<string, AnyField>)
        .filter(([key, field]) => {
          const label = field.label?.trim()
          const last = key.split('.').pop()!
          return !label || label === last || !/^[A-Z0-9]/.test(label)
        })
        .map(([key]) => `${type}.${key}`),
    )
    expect(missing).toEqual([])
  })
})

describe('conditional fields', () => {
  it('shows chosen records only when choosing by hand, and a category only for category lists', () => {
    const posts = hiddenFields.Posts!
    expect(posts.postIds({ mode: 'latest' })).toBe(true)
    expect(posts.postIds({ mode: 'manual' })).toBe(false)
    expect(posts.order({ mode: 'manual' })).toBe(true)
    expect(posts.order({ mode: 'featured' })).toBe(false)
    expect(posts.categoryId({ mode: 'category' })).toBe(false)
    expect(posts.categoryId({ mode: 'latest' })).toBe(true)
    for (const type of ['SelectedProjects', 'Logos', 'Services', 'Team'] as const)
      expect(Object.keys(hiddenFields[type]!)).toHaveLength(2)
  })
})
