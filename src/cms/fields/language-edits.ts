import type { Field, FieldHook } from 'payload'
import { isLocale } from '../../lib/locales'

// When each language's content was last changed: { en: "2026-…", fr: "2026-…" }. Payload keeps one
// updatedAt for every language, so the composer could not tell that the main language moved on
// after a translation was saved. The value is always rebuilt here from the stored copy (never
// taken from the request), and a language is stamped only when its translated fields changed.
export type LanguageEdits = Partial<Record<string, string>>

type FieldLike = {
  name?: string
  localized?: boolean
  type?: string
  fields?: FieldLike[]
  tabs?: FieldLike[]
}

// Top-level keys that hold translated content: localized fields, and groups or named tabs with any
// localized field inside. Rows, collapsibles and unnamed tabs are looked through.
export function translatedKeys(fields: FieldLike[]): string[] {
  const keys: string[] = []
  const hasLocalized = (field: FieldLike): boolean =>
    Boolean(field.localized) ||
    (field.fields || []).some(hasLocalized) ||
    (field.tabs || []).some(hasLocalized)
  const walk = (list: FieldLike[]) => {
    for (const field of list) {
      if (field.name && field.name !== 'languageEdits') {
        if (hasLocalized(field)) keys.push(field.name)
      } else {
        walk(field.fields || [])
        walk(field.tabs || [])
      }
    }
  }
  walk(fields)
  return keys
}

// The same value whatever the key order.
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  )

export function nextLanguageEdits({
  previous,
  locale,
  keys,
  data,
  original,
  now,
}: {
  previous: unknown
  locale: unknown
  keys: string[]
  data: Record<string, unknown>
  original: Record<string, unknown> | undefined
  now: string
}): LanguageEdits {
  const kept: LanguageEdits = {}
  if (previous && typeof previous === 'object' && !Array.isArray(previous))
    for (const [code, at] of Object.entries(previous))
      if (isLocale(code) && typeof at === 'string' && !Number.isNaN(Date.parse(at))) kept[code] = at
  if (!isLocale(locale)) return kept
  const changed =
    !original || keys.some((key) => key in data && stable(data[key]) !== stable(original[key]))
  return changed ? { ...kept, [locale]: now } : kept
}

const stamp: FieldHook = ({ data, originalDoc, req, collection }) =>
  nextLanguageEdits({
    previous: (originalDoc as Record<string, unknown> | undefined)?.languageEdits,
    locale: req.locale,
    keys: translatedKeys((collection?.fields || []) as FieldLike[]),
    data: (data || {}) as Record<string, unknown>,
    original: originalDoc as Record<string, unknown> | undefined,
    now: new Date().toISOString(),
  })

export const languageEditsField: Field = {
  name: 'languageEdits',
  type: 'json',
  admin: { hidden: true },
  hooks: { beforeChange: [stamp] },
}
