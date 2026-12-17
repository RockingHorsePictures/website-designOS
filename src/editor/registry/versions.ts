import { maxNesting, sectionSchemas, sectionTypes, slotsOf, type SectionType } from './schema'
import { siteSectionSchemas } from '../../site/sections/schemas'

// Every section's stored-props version. Props saved by an older version of a section carry that
// version in `props._v` (none means 1) and are upcast on read, so pages saved before a change to a
// section keep showing as saved. When a change to a section's props would no longer read what was
// saved before (a renamed or retyped setting, a changed meaning), bump its `version` and give it a
// `migrate(props, from)` that returns the current props from those saved at version `from`
// (docs/SECTIONS.md, "Changing a section"). Saves stamp sections whose type is past version 1.
type Props = Record<string, unknown>
export type SectionVersion = { version: number; migrate?: (props: Props, from: number) => Props }
export type SectionVersions = Partial<Record<string, SectionVersion>>

export const sectionVersions: Record<SectionType, SectionVersion> = Object.fromEntries([
  ...sectionTypes.map((type) => [type, { version: 1 }]),
  // The site's own sections carry their version and upcaster in their definition.
  ...siteSectionSchemas.map(({ type, version, migrate }) => [type, { version, migrate }]),
]) as Record<SectionType, SectionVersion>

const isObject = (value: unknown): value is Props =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const versionOf = (props: Props) =>
  typeof props._v === 'number' && Number.isInteger(props._v) && props._v >= 1 ? props._v : 1

type Mode = 'read' | 'save'
function current(section: unknown, versions: SectionVersions, mode: Mode, depth: number): unknown {
  if (!isObject(section) || !isObject(section.props) || typeof section.type !== 'string')
    return section
  let props = section.props
  const entry = versions[section.type]
  if (entry && entry.version > 1) {
    const stamped = typeof props._v === 'number'
    // A section without a version was stored before versioning (version 1), unless it already
    // fits the current rules: then it is new, from a client that left the version out. So a
    // change to a section must change its shape (rename a setting whose meaning changes).
    const fitsNow =
      !stamped &&
      Object.hasOwn(sectionSchemas, section.type) &&
      sectionSchemas[section.type as SectionType].safeParse({
        ...section,
        props: { ...props, _v: entry.version },
      }).success
    const from = fitsNow ? entry.version : versionOf(props)
    if (from < entry.version) {
      if (!entry.migrate) return section
      try {
        props = { ...entry.migrate({ ...props }, from), _v: entry.version }
      } catch {
        // Left as saved: the composer offers a repair, and pages skip it.
        return section
      }
    } else if (mode === 'save' && !stamped) props = { ...props, _v: entry.version }
  }
  // Sections inside a container (Columns, a site section's slots), at any depth.
  if (depth < maxNesting) {
    const nested: Props = {}
    for (const slot of slotsOf(section.type))
      if (Array.isArray(props[slot]))
        nested[slot] = (props[slot] as unknown[]).map((s) => current(s, versions, mode, depth + 1))
    if (Object.keys(nested).length) props = { ...props, ...nested }
  }
  return props === section.props ? section : { ...section, props }
}
// Same shape in, same shape out: only section props change.
function each<T>(value: T, versions: SectionVersions, mode: Mode): T {
  if (!isObject(value) || !Array.isArray(value.content)) return value
  return { ...value, content: value.content.map((s) => current(s, versions, mode, 0)) }
}

// Reading: sections saved by older versions are brought up to date (nothing is written).
export function upcastComposition<T>(value: T, versions: SectionVersions = sectionVersions) {
  return each(value, versions, 'read')
}
// Saving: everything is brought up to date and stamped with its section's current version.
export function prepareForSave<T>(value: T, versions: SectionVersions = sectionVersions) {
  return each(value, versions, 'save')
}
