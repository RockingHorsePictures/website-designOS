import { z } from 'zod'
export { z }
export * from './props'

// A site's own section, part 1 of 2: its stored shape. Pure TypeScript (no React, CSS or server
// code), because the CMS configuration, migrations and CLI tools load it. Part 2, with the
// composer fields, renderer and data loader, is defineSection (./define-section.ts).
//
//   // src/site/sections/Awards/schema.ts
//   export const awardsSchema = defineSectionSchema({
//     type: 'Awards', version: 1, label: 'Awards', category: 'Proof',
//     description: 'Awards the company has won, from the Awards collection.',
//     schema: { heading: short, awardIds: idList() },
//     defaults: { heading: '', awardIds: [] },
//   })
//
// List it in src/site/sections/schemas.ts. See docs/SECTIONS.md, "A site's own sections".
export type SectionCategory = 'Layout' | 'Text' | 'Media' | 'Records' | 'Proof' | 'Actions'
type Props = Record<string, unknown>
export type SiteSectionSchema<
  T extends string = string,
  S extends z.ZodRawShape = z.ZodRawShape,
> = {
  type: T
  // The stored-props version (src/editor/registry/versions.ts). Raise it with `migrate` when a
  // change would no longer read what pages saved before.
  version: number
  migrate?: (props: Props, from: number) => Props
  label: string
  category: SectionCategory
  description?: string
  // A picture of the section for the composer's add panel: a path under /public, such as
  // '/sections/case-grid.png'. Without one the panel draws a plain outline.
  thumbnail?: string
  // Props besides id, motion, anchor, appearance and _v, which every section has.
  schema: S
  // Starting values: neutral and empty, never copy.
  defaults: z.input<z.ZodObject<S>>
  // Sample props, filled in, for tests, the contract fixture page and AI tools (the section
  // catalog lists them). Never shown to visitors. Must fit the schema.
  example?: z.input<z.ZodObject<S>>
  // More filled-in samples for the contract fixture page: one per layout or option that looks
  // different (src/editor/registry/fixture.ts). Each must fit the schema.
  variants?: z.input<z.ZodObject<S>>[]
  // Slots that hold other sections, as prop name → composer label: `{ panels: 'Panels' }`.
  // Design OS adds each as a list of sections (empty by default), validated like a page's.
  // Render one with `ctx.slot('panels')`. Containers nest at most three deep.
  slots?: Record<string, string>
  // A section that can open a page, as Hero does: name the props holding its main heading and,
  // optionally, its lead image (a mediaRef) and main action (a linkRef). When it is the first
  // section and the page header is hidden (Page settings), its heading is the page's h1, its
  // image leads the page's structured data, and its action counts as the page's call to action.
  opening?: { heading: string; image?: string; action?: string }
}

export function defineSectionSchema<T extends string, S extends z.ZodRawShape>(
  definition: SiteSectionSchema<T, S>,
) {
  return definition
}

const reserved = ['id', 'motion', 'anchor', 'appearance', 'schedule', '_v']
// Checks one site section against Design OS's rules; throws a message naming the section.
export function checkSiteSection(definition: SiteSectionSchema, taken: Set<string>) {
  const where = `Site section "${definition.type}" (src/site/sections)`
  if (!/^[A-Z][A-Za-z0-9]*$/.test(definition.type))
    throw new Error(`${where}: the type must be PascalCase letters and digits.`)
  if (taken.has(definition.type))
    throw new Error(`${where}: that type is already used by Design OS or another site section.`)
  if (!Number.isInteger(definition.version) || definition.version < 1)
    throw new Error(`${where}: version must be a whole number from 1.`)
  if (definition.version > 1 && !definition.migrate)
    throw new Error(`${where}: version ${definition.version} needs migrate(props, from).`)
  const clash = Object.keys(definition.schema).filter((key) => reserved.includes(key))
  if (clash.length) throw new Error(`${where}: ${clash.join(', ')} are set by Design OS.`)
  for (const [name, label] of Object.entries(definition.slots ?? {})) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(name) || reserved.includes(name))
      throw new Error(`${where}: slot "${name}" needs a camelCase name that isn't reserved.`)
    if (Object.hasOwn(definition.schema, name))
      throw new Error(`${where}: slot "${name}" is also a prop; slots are added for you.`)
    if (typeof label !== 'string' || !label.trim())
      throw new Error(`${where}: slot "${name}" needs a label for the composer.`)
  }
  if (definition.opening) {
    const { heading, image, action } = definition.opening
    const named = (role: string, prop: string | undefined) => {
      if (prop !== undefined && !Object.hasOwn(definition.schema, prop))
        throw new Error(`${where}: opening.${role} names "${prop}", which isn't one of its props.`)
    }
    named('heading', heading)
    named('image', image)
    named('action', action)
    if (typeof heading !== 'string' || !heading)
      throw new Error(`${where}: opening.heading must name the prop holding its main heading.`)
  }
  const defaults = z.object(definition.schema).strict().safeParse(definition.defaults)
  if (!defaults.success)
    throw new Error(
      `${where}: its defaults don't fit its schema (${defaults.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}).`,
    )
  const samples = [
    ...(definition.example === undefined ? [] : [['example', definition.example] as const]),
    ...(definition.variants ?? []).map((variant, i) => [`variant ${i + 1}`, variant] as const),
  ]
  for (const [name, sample] of samples) {
    const checked = z.object(definition.schema).strict().safeParse(sample)
    if (!checked.success)
      throw new Error(
        `${where}: its ${name} doesn't fit its schema (${checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}).`,
      )
  }
}
