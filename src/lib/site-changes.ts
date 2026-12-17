import type { Snapshot, SnapshotBody } from './releases'

// What differs between two versions of the whole site (the workspace, the Preview, the Live
// release), record by record and field by field, in every language. Used by the admin's status bar,
// "What changed" and per-page badges. Values shown are short text only; never secrets or hashes.
export type FieldChange = { field: string; label?: string; before?: string; after?: string }
export type RecordChange = {
  area: 'collection' | 'global'
  slug: string
  id?: string
  title: string
  // What the record is, as the admin names it ("Page", "Theme tokens"); set by site-state.ts.
  type?: string
  kind: 'added' | 'changed' | 'removed'
  fields: FieldChange[]
  locales: string[]
}

// Bookkeeping that changes on every save without changing what visitors see. `languageEdits`
// (when each language last changed) moves only with a translated field, which is listed itself.
const ignored = new Set([
  'updatedAt',
  'createdAt',
  '_status',
  'id',
  'sizes',
  'prefix',
  'languageEdits',
])
// Never shown as values: page passwords are stored as hashes inside releases, and a custom
// order is an internal key (a reorder is reported as a change of Position).
const hidden = new Set(['pagePassword', '_order'])
const fixedLabels: Record<string, string> = { _order: 'Position' }

const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  ) ?? 'null'
const shown = (field: string, value: unknown): string | undefined => {
  if (hidden.has(field)) return undefined
  if (typeof value === 'string') return value.length > 160 ? `${value.slice(0, 157)}…` : value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return undefined
}
export const titleOf = (doc: Record<string, unknown> | undefined, fallback: string) =>
  String(
    doc?.title || doc?.name || doc?.label || doc?.alt || doc?.filename || doc?.from || fallback,
  )

function fieldChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => !ignored.has(key),
  )
  const out: FieldChange[] = []
  for (const field of keys.sort())
    if (stable(before[field]) !== stable(after[field]))
      out.push({
        field,
        ...(fixedLabels[field] && { label: fixedLabels[field] }),
        before: shown(field, before[field]),
        after: shown(field, after[field]),
      })
  return out
}

function compareBodies(
  before: SnapshotBody | null | undefined,
  after: SnapshotBody | null | undefined,
): RecordChange[] {
  const out: RecordChange[] = []
  const slugs = new Set([
    ...Object.keys(before?.collections || {}),
    ...Object.keys(after?.collections || {}),
  ])
  for (const slug of slugs) {
    const old = new Map(
      ((before?.collections as Record<string, Record<string, unknown>[]>)?.[slug] || []).map(
        (doc) => [String(doc.id), doc],
      ),
    )
    const next = new Map(
      ((after?.collections as Record<string, Record<string, unknown>[]>)?.[slug] || []).map(
        (doc) => [String(doc.id), doc],
      ),
    )
    for (const [id, doc] of next) {
      const previous = old.get(id)
      if (!previous)
        out.push({
          area: 'collection',
          slug,
          id,
          title: titleOf(doc, `#${id}`),
          kind: 'added',
          fields: [],
          locales: [],
        })
      else {
        const fields = fieldChanges(previous, doc)
        if (fields.length)
          out.push({
            area: 'collection',
            slug,
            id,
            title: titleOf(doc, `#${id}`),
            kind: 'changed',
            fields,
            locales: [],
          })
      }
    }
    for (const [id, doc] of old)
      if (!next.has(id))
        out.push({
          area: 'collection',
          slug,
          id,
          title: titleOf(doc, `#${id}`),
          kind: 'removed',
          fields: [],
          locales: [],
        })
  }
  const globals = new Set([
    ...Object.keys(before?.globals || {}),
    ...Object.keys(after?.globals || {}),
  ])
  for (const slug of globals) {
    const fields = fieldChanges(
      ((before?.globals as Record<string, Record<string, unknown>>)?.[slug] || {}) as Record<
        string,
        unknown
      >,
      ((after?.globals as Record<string, Record<string, unknown>>)?.[slug] || {}) as Record<
        string,
        unknown
      >,
    )
    if (fields.length)
      out.push({ area: 'global', slug, title: slug, kind: 'changed', fields, locales: [] })
  }
  return out
}

// Every language: one entry per record, naming the languages that changed.
export function compareSnapshots(
  before: Snapshot | null | undefined,
  after: Snapshot | null | undefined,
): RecordChange[] {
  const main = before?.locale || after?.locale || 'en'
  const bodies: [string, SnapshotBody | null | undefined, SnapshotBody | null | undefined][] = [
    [main, before, after],
  ]
  const languages = new Set([
    ...Object.keys(before?.translations || {}),
    ...Object.keys(after?.translations || {}),
  ])
  for (const locale of languages)
    bodies.push([locale, before?.translations?.[locale], after?.translations?.[locale]])
  const merged = new Map<string, RecordChange>()
  for (const [locale, a, b] of bodies)
    for (const change of compareBodies(a, b)) {
      const key = `${change.area}:${change.slug}:${change.id ?? ''}`
      const found = merged.get(key)
      if (!found) merged.set(key, { ...change, locales: [locale] })
      else {
        found.locales.push(locale)
        for (const field of change.fields)
          if (!found.fields.some((f) => f.field === field.field)) found.fields.push(field)
      }
    }
  return [...merged.values()]
}
