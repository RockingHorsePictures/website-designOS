import type { z } from 'zod'
import {
  blockCompositionSchema,
  compositionSchema,
  maxNesting,
  nestingProblems,
  rootProps,
  sectionMeta,
  sectionSchemas,
  slotsOf,
  type AnySection,
  type Composition,
  type SectionType,
} from './schema'
import { upcastComposition } from './versions'

// Why a stored composition does not open, section by section, and the smallest repairs: the
// composer never opens an invalid composition as empty (Save would then wipe the page). People
// repair one section (its invalid settings go back to their starting values) or remove it; every
// other section is kept exactly as stored.

type Raw = Record<string, unknown>
type Section = { type?: unknown; props?: Raw } & Raw
export type SectionProblem = {
  index: number
  type: string
  label: string
  heading: string | null
  problems: string[]
  // Whether resetting only the invalid settings makes the section valid.
  repairable: boolean
}
export type Diagnosis =
  | { state: 'empty' }
  | { state: 'valid'; composition: Composition }
  | {
      state: 'invalid'
      sections: SectionProblem[]
      // Problems with the page as a whole (not one section); fixed by "Repair the structure".
      structure: string[]
      total: number
    }

const isObject = (value: unknown): value is Raw =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const known = (type: unknown): type is SectionType =>
  typeof type === 'string' && Object.hasOwn(sectionSchemas, type)
const schemaFor = (collection: 'pages' | 'blocks') =>
  collection === 'blocks' ? blockCompositionSchema : compositionSchema

const fieldName = (path: PropertyKey[]) =>
  path
    .filter((part) => part !== 'props')
    .map((part) => (typeof part === 'number' ? `#${part + 1}` : String(part)))
    .join(' › ')
function readable(issue: z.core.$ZodIssue) {
  if (issue.path.length === 1 && issue.path[0] === 'content' && issue.code === 'too_big')
    return 'There are more than 60 sections: remove some.'
  const where = fieldName(issue.path)
  if (issue.code === 'unrecognized_keys')
    return `Unknown setting${issue.keys.length === 1 ? '' : 's'}${where ? ` in ${where}` : ''}: ${issue.keys.join(', ')}`
  return where ? `${where}: ${issue.message}` : issue.message
}

// Problems with one section, checked against its own type's rules.
function sectionIssues(section: unknown) {
  if (!isObject(section)) return { issues: null, message: 'Not a section.' }
  if (!known(section.type))
    return { issues: null, message: `Unknown section type “${String(section.type ?? 'none')}”.` }
  const result = sectionSchemas[section.type].safeParse(section)
  return { issues: result.success ? [] : result.error.issues, message: null }
}

// Resets each invalid setting to the section type's starting value (or removes an unknown one),
// including inside containers (Columns, a site section's slots). Null when the section cannot be repaired that way.
export function repairSection(section: unknown, depth = 0): Section | null {
  if (!isObject(section) || !known(section.type) || depth > maxNesting) return null
  const type = section.type
  let current: Section = {
    type,
    props: isObject(section.props) ? structuredClone(section.props) : {},
  }
  const defaults = sectionMeta[type].defaults as Raw
  for (let round = 0; round < 6; round++) {
    const { issues } = sectionIssues(current)
    if (!issues) return null
    if (!issues.length) return current
    const props = current.props as Raw
    for (const issue of issues) {
      const [first, key, index] = issue.path
      if (first !== 'props') {
        // Settings outside props (or the props object itself) are not kept.
        if (issue.code === 'unrecognized_keys') current = { type, props }
        else if (!issue.path.length) current = { type, props }
        continue
      }
      if (key === undefined) {
        if (issue.code === 'unrecognized_keys') for (const extra of issue.keys) delete props[extra]
        continue
      }
      const name = String(key)
      if (name === 'id') {
        props.id = crypto.randomUUID()
        continue
      }
      // A section inside a container: repair it in its slot, or the container can't be repaired.
      if (slotsOf(type).includes(name) && typeof index === 'number') {
        const slot = props[name] as unknown[]
        const fixed = Array.isArray(slot) ? repairSection(slot[index], depth + 1) : null
        if (!fixed) return null
        slot[index] = fixed
        continue
      }
      if (issue.code === 'unrecognized_keys') {
        const target = issue.path.slice(1).reduce<unknown>((at, part) => {
          return isObject(at) || Array.isArray(at) ? (at as Raw)[part as string] : undefined
        }, props)
        if (isObject(target)) for (const extra of issue.keys) delete target[extra]
        continue
      }
      if (Object.hasOwn(defaults, name)) props[name] = structuredClone(defaults[name])
      else delete props[name]
    }
  }
  return sectionIssues(current).issues?.length === 0 ? current : null
}

const contentOf = (value: unknown): unknown[] =>
  isObject(value) && Array.isArray(value.content) ? value.content : []

export function diagnoseComposition(
  stored: unknown,
  collection: 'pages' | 'blocks' = 'pages',
): Diagnosis {
  // Nothing stored yet (a new page): the composer starts empty, which loses nothing.
  if (stored === null || stored === undefined) return { state: 'empty' }
  // Sections saved by older versions are judged (and opened) as brought up to date.
  const value = upcastComposition(stored)
  const whole = schemaFor(collection).safeParse(value)
  if (whole.success) return { state: 'valid', composition: whole.data as Composition }
  const content = contentOf(value)
  const sections: SectionProblem[] = []
  // Every section inside one, at any depth (raw data: anything unexpected is skipped).
  const within = (section: unknown): unknown[] =>
    isObject(section) && isObject(section.props)
      ? slotsOf(section.type).flatMap((slot) => {
          const list = (section.props as Raw)[slot]
          return Array.isArray(list) ? list.flatMap((s) => [s, ...within(s)]) : []
        })
      : []
  const nested = (section: unknown) =>
    collection === 'blocks' &&
    [section, ...within(section)].some((s) => isObject(s) && s.type === 'GlobalBlock')
  content.forEach((section, index) => {
    const { issues, message: found } = sectionIssues(section)
    // A reusable block cannot contain another one (no loops), and containers nest only so deep:
    // only removing (or moving) sections helps.
    const loop = nested(section)
      ? 'A reusable block cannot contain another reusable block.'
      : nestingProblems([section])[0]?.message || null
    const message = found || loop
    if (issues && !issues.length && !loop) return
    const raw = (isObject(section) ? section : {}) as Section
    const type = String(raw.type ?? 'unknown')
    const props = isObject(raw.props) ? raw.props : {}
    sections.push({
      index,
      type,
      label: known(raw.type) ? sectionMeta[raw.type].label : type,
      heading: typeof props.heading === 'string' && props.heading ? props.heading : null,
      problems: message ? [message] : issues!.map(readable),
      repairable: !loop && repairSection(section) !== null,
    })
  })
  // Problems that are not one section's: the outer shape, duplicate IDs, too many sections, or a
  // reusable block inside a reusable block.
  const structure = whole.error.issues
    .filter((issue) => !(issue.path[0] === 'content' && typeof issue.path[1] === 'number'))
    .filter((issue) => !(issue.code === 'custom' && /reusable block/.test(issue.message)))
    .filter((issue) => !(issue.code === 'custom' && /nested|columns/i.test(issue.message)))
    .map((issue) => readable(issue))
  if (!isObject(value) || !Array.isArray(value.content))
    structure.unshift('The sections are not stored as a list.')
  return { state: 'invalid', sections, structure: [...new Set(structure)], total: content.length }
}

export type SkippedSection = { index: number; type: string; problems: string[] }
// For showing a page: every section that fits its rules, in order, brought up to date. The rest
// are skipped and reported, so one bad section never hides the page (or the other sections of a
// container).
export function readComposition(
  stored: unknown,
  collection: 'pages' | 'blocks' = 'pages',
): { composition: Composition; skipped: SkippedSection[] } {
  const value = upcastComposition(stored)
  const whole = schemaFor(collection).safeParse(value)
  if (whole.success) return { composition: whole.data as Composition, skipped: [] }
  const root = isObject(value) && isObject(value.root) ? value.root : {}
  const rootResult = rootProps.safeParse(isObject(root.props) ? root.props : {})
  const content: AnySection[] = []
  const skipped: SkippedSection[] = []
  const ids = new Set<string>()
  const typeOf = (s: unknown) => (isObject(s) ? String(s.type ?? 'unknown') : 'unknown')
  // Why a section can't be shown, or null when it can.
  const problemsOf = (section: unknown, parent: string | null, depth: number): string[] | null => {
    if (depth > maxNesting) return [`Sections can be nested at most ${maxNesting} deep.`]
    const { issues, message } = sectionIssues(section)
    if (message) return [message]
    if (issues!.length) return issues!.map(readable)
    const s = section as { type: string; props: { id: string } }
    if (parent === 'Columns' && s.type === 'Columns') return ['Columns cannot hold other columns.']
    if (collection === 'blocks' && s.type === 'GlobalBlock')
      return ['A reusable block cannot contain another reusable block.']
    if (ids.has(s.props.id)) return ['Another section has the same ID.']
    return null
  }
  contentOf(value).forEach((section, index) => {
    if (content.length >= 60) {
      skipped.push({ index, type: typeOf(section), problems: ['More than 60 sections.'] })
      return
    }
    // Inside a container, each section is kept or skipped on its own, at every depth.
    const keepInside = (outer: unknown, depth: number): unknown => {
      if (!isObject(outer) || !isObject(outer.props) || !slotsOf(outer.type).length) return outer
      const props = { ...outer.props }
      const label = known(outer.type) ? sectionMeta[outer.type].label : String(outer.type)
      for (const slot of slotsOf(outer.type))
        if (Array.isArray(props[slot]))
          props[slot] = (props[slot] as unknown[])
            .map((inner) => keepInside(inner, depth + 1))
            .filter((inner) => {
              const problems = problemsOf(inner, String(outer.type), depth + 1)
              if (problems)
                skipped.push({ index, type: `${typeOf(inner)} (in ${label})`, problems })
              else ids.add((inner as { props: { id: string } }).props.id)
              return !problems
            })
      return { ...outer, props }
    }
    const candidate = keepInside(section, 0)
    const problems = problemsOf(candidate, null, 0)
    if (problems) skipped.push({ index, type: typeOf(section), problems })
    else {
      content.push(candidate as AnySection)
      ids.add((candidate as { props: { id: string } }).props.id)
    }
  })
  return {
    composition: { root: { props: rootResult.success ? rootResult.data : {} }, content },
    skipped,
  }
}

// Removes one section (by its position), keeping everything else exactly as stored.
export function removeSection(stored: unknown, index: number) {
  const value = upcastComposition(stored)
  const copy = isObject(value) ? structuredClone(value) : { root: { props: {} }, content: [] }
  const content = Array.isArray(copy.content) ? copy.content : []
  content.splice(index, 1)
  return { ...copy, content }
}

// Repairs one section in place (see repairSection); unchanged when it cannot be repaired.
export function repairSectionAt(stored: unknown, index: number) {
  const value = upcastComposition(stored)
  const copy = isObject(value) ? structuredClone(value) : { root: { props: {} }, content: [] }
  const content = Array.isArray(copy.content) ? copy.content : []
  const fixed = repairSection(content[index])
  if (fixed) content[index] = fixed
  return { ...copy, content }
}

// The page as a whole: keeps the root settings and the list of sections, drops anything else
// stored beside them, and gives repeated section IDs new ones. Sections are not changed or removed.
export function repairStructure(stored: unknown) {
  const value = upcastComposition(stored)
  const source = isObject(value) ? structuredClone(value) : {}
  const root = isObject(source.root) ? source.root : { props: {} }
  const content = contentOf(source)
  const seen = new Set<string>()
  const unique = (section: unknown) => {
    if (!isObject(section) || !isObject(section.props)) return
    const id = section.props.id
    if (typeof id === 'string' && seen.has(id)) section.props.id = crypto.randomUUID()
    if (typeof section.props.id === 'string') seen.add(section.props.id)
    for (const slot of ['first', 'second', 'third'])
      if (Array.isArray(section.props[slot])) (section.props[slot] as unknown[]).forEach(unique)
  }
  content.forEach(unique)
  return { root, content }
}
