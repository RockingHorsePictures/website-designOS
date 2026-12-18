import type { TextKey } from './english'

// Fills a phrase's `{name}` slots.
export function fill(text: string, values: Record<string, string | number> = {}) {
  return text.replace(/\{(\w+)\}/g, (slot, name: string) =>
    name in values ? String(values[name]) : slot,
  )
}
export type Translate = (key: TextKey, values?: Record<string, string | number>) => string
