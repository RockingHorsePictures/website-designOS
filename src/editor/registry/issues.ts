import { sectionLabel } from '../../cms/section-locks'
import { columnSlots } from './schema'

// Turns a validation issue into words an editor can act on: which section, which field, what's
// wrong. "Video section “Our showreel” › Upload date: Use YYYY-MM-DD."
export type Issue = { path: PropertyKey[]; message: string }
type Section = { type?: string; props?: Record<string, unknown> }
// The composer's field definitions, for their labels; without them, keys become words.
export type FieldLabels = (type: string, keys: string[]) => string | undefined

const slots = new Set<string>(columnSlots)
const words = (key: string) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase())

export function describeIssue(issue: Issue, composition: unknown, labels?: FieldLabels): string {
  const path = issue.path.map((part) => (typeof part === 'symbol' ? String(part) : part))
  if (path[0] === 'root') return `Page settings: ${issue.message}`
  if (path[0] !== 'content' || typeof path[1] !== 'number') return issue.message
  let section = ((composition as { content?: Section[] })?.content || [])[path[1]]
  let rest = path.slice(2)
  // Sections inside Columns: content[i].props.first[j]…
  while (
    rest[0] === 'props' &&
    typeof rest[1] === 'string' &&
    slots.has(rest[1]) &&
    typeof rest[2] === 'number'
  ) {
    const inner = (section?.props?.[rest[1]] as Section[] | undefined)?.[rest[2]]
    if (!inner) break
    section = inner
    rest = rest.slice(3)
  }
  const where = sectionLabel(section as never)
  if (rest[0] !== 'props' || rest.length < 2) return `${where}: ${issue.message}`
  // The field, with list items numbered from 1: "Questions › 2 › Answer".
  const keys: string[] = []
  const parts: string[] = []
  for (const part of rest.slice(1)) {
    if (typeof part === 'number') {
      parts.push(String(part + 1))
      continue
    }
    keys.push(part)
    parts.push(labels?.(section?.type || '', [...keys]) || words(part))
  }
  return `${where} › ${parts.join(' › ')}: ${issue.message}`
}

// The first problem, and how many more there are.
export function describeIssues(issues: Issue[], composition: unknown, labels?: FieldLabels) {
  if (!issues.length) return 'A section has an invalid setting.'
  const first = describeIssue(issues[0], composition, labels)
  return issues.length > 1 ? `${first} (and ${issues.length - 1} more)` : first
}

// Field labels from the composer's Puck config (nested object and list fields included).
type FieldDef = {
  label?: string
  objectFields?: Record<string, FieldDef>
  arrayFields?: Record<string, FieldDef>
}
export const labelsFrom =
  (components: Record<string, { fields?: Record<string, FieldDef> } | undefined>): FieldLabels =>
  (type, keys) => {
    let fields = components[type]?.fields
    let field: FieldDef | undefined
    for (const key of keys) {
      field = fields?.[key]
      if (!field) return undefined
      fields = field.objectFields || field.arrayFields
    }
    return field?.label
  }

// For Payload field validation: true, or what is wrong and where.
export const describeValidity = (
  result: { success: true } | { success: false; error: { issues: Issue[] } },
  composition: unknown,
) => result.success || describeIssues(result.error.issues, composition)
