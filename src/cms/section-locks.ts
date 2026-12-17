import { innerSections, sectionMeta } from '../editor/registry/schema'

type Policy = { state?: string; by?: string; at?: string }

// Sections of a page or reusable block are locked one at a time: `section:<id>` in protection,
// beside the field approvals. A locked section keeps its settings (and, for a container such as
// Columns, the sections inside it) and cannot be removed; the sections around it can still change and move.
export const sectionPrefix = 'section:'
export const sectionKey = (id: string) => `${sectionPrefix}${id}`
type StoredSection = { type?: string; props?: Record<string, unknown> }
export function compositionSections(composition: unknown): StoredSection[] {
  const content = (composition as { content?: unknown } | null)?.content
  if (!Array.isArray(content)) return []
  // Nested sections follow their container, at any depth.
  const walk = (list: StoredSection[]): StoredSection[] =>
    list.flatMap((section) => [section, ...walk(innerSections(section) as StoredSection[])])
  return walk(content as StoredSection[])
}
// "Hero section “Welcome”": the section's kind and, when it has one, its heading.
export function sectionLabel(section: StoredSection | undefined) {
  const type = section?.type || 'Section'
  const kind = (sectionMeta as Record<string, { label?: string }>)[type]?.label || type
  const heading = [section?.props?.heading, section?.props?.title].find(
    (value): value is string => typeof value === 'string' && value.trim() !== '',
  )
  const short = heading && heading.length > 48 ? `${heading.slice(0, 47)}…` : heading
  return `${kind} section${short ? ` “${short}”` : ''}`
}
export const sectionLockedMessage = (label: string, policy?: Policy) =>
  `The ${label} is locked${policy?.by ? ` by ${policy.by}` : ''}. Ask ${policy?.by ? 'them or ' : ''}an administrator to unlock it in the page composer before changing or removing it.`
