import { z } from 'zod'
import { listingOrders } from '../../lib/ordering'
import { anchorPattern } from '../../lib/urls'
import { shownAt } from '../../lib/schedule'
import { appearanceLists, appearanceValue } from '../../lib/appearance'
import { siteAppearance } from '../../site/appearance'
import { embedURL, emptyLink, emptyMedia, href, id, linkRef, mediaRef, short, text } from './props'
import { siteSectionSchemas } from '../../site/sections/schemas'
import { checkSiteSection, type SectionCategory } from './define'
export { linkRef, mediaRef }

// Section contracts: the stored shape of every editor-facing section. Pure TypeScript so the CMS
// config, CLI tools and tests can import it. Renderers live in src/components/sections and Puck
// fields in ./config.tsx; tests/unit/registry.test.ts keeps all three in step.
//
// This base library is a structural safety net so owners can build and extend pages after launch.
// It is not a design template. Bespoke site designs add their own sections (see docs/SECTIONS.md) and
// may restyle or replace these renderers, keeping each section's stored props compatible.

const factRef = id.nullable()
const mode = z.enum(['all', 'manual'])
// How a list section orders its records; 'default' follows Site Settings → Listing order.
export const sectionOrders = ['default', ...listingOrders] as const
const order = z.enum(sectionOrders).optional()

// Entrance animation presets, defined in code (src/styles/proof.css). Optional on every section;
// reduced-motion preferences always turn them off.
export const motionPresets = ['none', 'fade', 'rise', 'zoom', 'slide', 'stagger', 'scroll'] as const
// Tone, spacing and which screens show it, from lists in code (src/lib/appearance.ts and the
// site's src/site/appearance.ts). Stored values need only be safe names: one a site no longer
// lists has no effect rather than making the section invalid.
export const appearance = appearanceLists(siteAppearance)
const appearanceName = (list: { value: string }[]) =>
  z
    .string()
    .regex(appearanceValue)
    .describe(`One of: ${list.map((o) => o.value).join(', ')}.`)
const appearanceSchema = z
  .object({
    tone: appearanceName(appearance.tones).optional(),
    spacing: appearanceName(appearance.spacing).optional(),
    show: z.enum(['all', 'small', 'large']).optional(),
  })
  .strict()
const moment = z.union([z.literal(''), z.iso.datetime({ offset: true })]).optional()
const scheduleSchema = z
  .object({ from: moment, until: moment })
  .strict()
  .refine((s) => !s.from || !s.until || Date.parse(s.from) < Date.parse(s.until), {
    message: 'A section must start showing before it stops.',
  })
const section = <T extends string, P extends z.ZodRawShape>(type: T, props: P) =>
  z
    .object({
      type: z.literal(type),
      props: z
        .object({
          id: z.string().min(1),
          motion: z.enum(motionPresets).optional(),
          // A name for links to this section (`#name`); empty for none.
          anchor: z.union([z.literal(''), z.string().regex(anchorPattern)]).optional(),
          appearance: appearanceSchema.optional(),
          // Shown only from and/or until a moment (src/lib/schedule.ts); empty for always.
          schedule: scheduleSchema.optional(),
          // The version of these settings (src/editor/registry/versions.ts); set when saved.
          _v: z.number().int().min(1).optional(),
          ...props,
        })
        .strict(),
    })
    .strict()

const leafSchemas = {
  // Original proof sections: IDs and props are stored in existing pages; keep them compatible.
  Intro: section('Intro', { heading: text, body: text, style: z.enum(['plain', 'surface']) }),
  CallToAction: section('CallToAction', { heading: text, body: text, label: text, href }),
  SelectedProjects: section('SelectedProjects', {
    heading: text,
    mode: z.enum(['latest', 'featured', 'manual']),
    order,
    projectIds: z.array(id).max(24),
    limit: z.number().int().min(1).max(24),
  }),
  Hero: section('Hero', {
    eyebrow: short,
    heading: text,
    body: text,
    media: mediaRef,
    primary: linkRef,
    secondary: linkRef,
    layout: z.enum(['stacked', 'split', 'background']),
  }),
  Text: section('Text', { heading: text, body: text, width: z.enum(['narrow', 'wide']) }),
  TextMedia: section('TextMedia', {
    heading: text,
    body: text,
    media: mediaRef,
    link: linkRef,
    mediaPosition: z.enum(['start', 'end']),
  }),
  Media: section('Media', {
    media: mediaRef,
    caption: short,
    size: z.enum(['content', 'wide', 'full']),
  }),
  Gallery: section('Gallery', {
    heading: text,
    items: z.array(z.object({ media: mediaRef, caption: short }).strict()).max(48),
  }),
  Video: section('Video', {
    heading: text,
    provider: z.enum(['vimeo', 'youtube']),
    videoId: z.string().regex(/^[A-Za-z0-9_-]{0,32}$/, 'Enter the video ID only.'),
    title: short,
    description: text,
    transcript: text,
    uploadDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Use YYYY-MM-DD.'),
    poster: mediaRef,
  }),
  Features: section('Features', {
    heading: text,
    intro: text,
    columns: z.enum(['2', '3', '4']),
    items: z
      .array(z.object({ title: short, body: text, link: linkRef, media: mediaRef }).strict())
      .max(24),
  }),
  Stats: section('Stats', {
    heading: text,
    items: z.array(z.object({ value: short, label: short, factId: factRef }).strict()).max(12),
  }),
  Quotes: section('Quotes', {
    heading: text,
    items: z
      .array(
        z
          .object({ quote: text, name: short, role: short, organisation: short, factId: factRef })
          .strict(),
      )
      .max(12),
  }),
  // Approved Facts with their public sources (src/lib/public-facts.ts): only verified facts a
  // person has marked "Can be cited on the website" are shown.
  Citation: section('Citation', { factId: factRef }),
  Sources: section('Sources', {
    heading: text,
    items: z.array(z.object({ factId: factRef }).strict()).max(30),
  }),
  Logos: section('Logos', { heading: text, mode, order, clientIds: z.array(id).max(48) }),
  FAQ: section('FAQ', {
    heading: text,
    items: z.array(z.object({ question: short, answer: text }).strict()).max(40),
    structuredData: z.boolean(),
  }),
  Services: section('Services', {
    heading: text,
    mode,
    order,
    serviceIds: z.array(id).max(48),
    limit: z.number().int().min(1).max(48),
  }),
  Team: section('Team', {
    heading: text,
    mode,
    order,
    memberIds: z.array(id).max(100),
    limit: z.number().int().min(1).max(100),
  }),
  Contact: section('Contact', {
    heading: text,
    body: text,
    showDetails: z.boolean(),
    form: z.boolean(),
    submitLabel: short,
    successMessage: short,
  }),
  Steps: section('Steps', {
    heading: text,
    intro: text,
    items: z.array(z.object({ title: short, body: text }).strict()).max(12),
  }),
  // Answer-first patterns: the direct answer before the detail, a short summary, and a
  // comparison as a real table (headers for each row and column).
  KeyAnswer: section('KeyAnswer', {
    question: short,
    answer: text,
    points: z.array(z.object({ text: short }).strict()).max(8),
    structuredData: z.boolean(),
  }),
  Summary: section('Summary', {
    heading: short,
    points: z.array(z.object({ text: short }).strict()).max(12),
  }),
  Comparison: section('Comparison', {
    heading: text,
    intro: text,
    caption: short,
    columns: z.array(z.object({ label: short }).strict()).max(6),
    rows: z
      .array(
        z
          .object({ label: short, cells: z.array(z.object({ value: short }).strict()).max(6) })
          .strict(),
      )
      .max(40),
  }),
  Pricing: section('Pricing', {
    heading: text,
    intro: text,
    plans: z
      .array(
        z
          .object({
            name: short,
            price: short,
            period: short,
            description: text,
            features: text,
            link: linkRef,
            highlighted: z.boolean(),
          })
          .strict(),
      )
      .max(6),
    note: text,
  }),
  Posts: section('Posts', {
    heading: text,
    mode: z.enum(['latest', 'featured', 'category', 'manual']),
    order,
    categoryId: id.nullable(),
    postIds: z.array(id).max(24),
    limit: z.number().int().min(1).max(24),
  }),
  Form: section('Form', { heading: text, body: text, formId: id.nullable() }),
  Embed: section('Embed', {
    title: short,
    url: embedURL,
    aspect: z.enum(['16:9', '4:3', '1:1', 'tall']),
    caption: short,
  }),
  GlobalBlock: section('GlobalBlock', { blockId: id.nullable() }),
}
// The site's own sections (src/site/sections/schemas.ts), checked as they load. They are typed as
// their own definitions; core code treats them like any section it doesn't name.
// Sections that hold others ("containers"): Columns, and site sections that declare `slots`.
// Each slot holds up to 12 sections of any kind, nested at most `maxNesting` deep, except that
// Columns never sit directly in Columns (too narrow). The composition checks both; a section on
// its own is checked for its own settings, including what its slots hold.
export const maxNesting = 3
export const columnSlots = ['first', 'second', 'third'] as const
const siteSlots: Record<string, readonly string[]> = Object.fromEntries(
  siteSectionSchemas.map((definition) => [definition.type, Object.keys(definition.slots ?? {})]),
)
// The slot props a section type holds other sections in (none for most).
export function slotsOf(type: unknown): readonly string[] {
  if (type === 'Columns') return columnSlots
  return typeof type === 'string' && Object.hasOwn(siteSlots, type) ? siteSlots[type] : []
}
// Every section any section's slots could hold; filled in once all sections are defined.
let anySection: z.ZodType = z.never()
const taken = new Set<string>([...Object.keys(leafSchemas), 'Columns'])
const siteSchemas = Object.fromEntries(
  siteSectionSchemas.map((definition) => {
    checkSiteSection(definition, taken)
    taken.add(definition.type)
    const slots = Object.fromEntries(
      Object.keys(definition.slots ?? {}).map((name) => [
        name,
        z.array(z.lazy(() => anySection)).max(12),
      ]),
    )
    return [definition.type, section(definition.type, { ...definition.schema, ...slots })]
  }),
)
// Typed as the sections it can hold without nesting, which is how most code reads it.
type LeafSection = (typeof leafSchemas)[keyof typeof leafSchemas]
const slot = z.array(z.lazy(() => anySection)).max(12) as unknown as z.ZodArray<LeafSection>
const coreSchemas = {
  ...leafSchemas,
  Columns: section('Columns', {
    layout: z.enum(['1-1', '2-1', '1-2', '1-1-1']),
    align: z.enum(['start', 'center']),
    first: slot,
    second: slot,
    third: slot,
  }),
}
export const sectionSchemas = { ...coreSchemas, ...siteSchemas } as typeof coreSchemas
anySection = z.discriminatedUnion(
  'type',
  Object.values(sectionSchemas) as unknown as [
    (typeof sectionSchemas)[keyof typeof sectionSchemas],
    ...(typeof sectionSchemas)[keyof typeof sectionSchemas][],
  ],
)
// Whether a section type is one of this site's own (src/site/sections).
export const isSiteSection = (type: string) => Object.hasOwn(siteSchemas, type)
export type SectionType = keyof typeof sectionSchemas
export type SectionOf<T extends SectionType> = z.infer<(typeof sectionSchemas)[T]>
export type SectionProps<T extends SectionType> = Omit<SectionOf<T>['props'], 'id'>
export type AnySection = { [T in SectionType]: SectionOf<T> }[SectionType]

// Editor metadata and starting values. Defaults are neutral and empty: they are never copy.
export const sectionMeta: {
  [T in SectionType]: {
    label: string
    category: SectionCategory
    description: string
    thumbnail?: string
    defaults: SectionProps<T>
    // A site section's filled-in samples (src/editor/registry/fixture.ts).
    example?: Record<string, unknown>
    variants?: Record<string, unknown>[]
  }
} = {
  Intro: {
    label: 'Introduction',
    category: 'Text',
    description: 'A heading and short paragraph.',
    defaults: { heading: '', body: '', style: 'plain' },
  },
  CallToAction: {
    label: 'Call to action',
    category: 'Actions',
    description: 'A prompt with one link.',
    defaults: { heading: '', body: '', label: '', href: '/' },
  },
  SelectedProjects: {
    label: 'Selected case studies',
    category: 'Records',
    description: 'Case study records, by latest, featured or chosen.',
    defaults: { heading: '', mode: 'latest', order: 'default', projectIds: [], limit: 3 },
  },
  Hero: {
    label: 'Hero',
    category: 'Text',
    description: 'Opening statement with optional image and actions.',
    defaults: {
      eyebrow: '',
      heading: '',
      body: '',
      media: emptyMedia,
      primary: emptyLink,
      secondary: emptyLink,
      layout: 'stacked',
    },
  },
  Text: {
    label: 'Text',
    category: 'Text',
    description: 'Formatted text: paragraphs, subheadings, lists and links.',
    defaults: { heading: '', body: '', width: 'narrow' },
  },
  TextMedia: {
    label: 'Text and image',
    category: 'Media',
    description: 'Text beside an image.',
    defaults: { heading: '', body: '', media: emptyMedia, link: emptyLink, mediaPosition: 'end' },
  },
  Media: {
    label: 'Image',
    category: 'Media',
    description: 'One image with an optional caption.',
    defaults: { media: emptyMedia, caption: '', size: 'content' },
  },
  Gallery: {
    label: 'Gallery',
    category: 'Media',
    description: 'A set of images.',
    defaults: { heading: '', items: [] },
  },
  Video: {
    label: 'Video',
    category: 'Media',
    description: 'A Vimeo or YouTube video with transcript.',
    defaults: {
      heading: '',
      provider: 'vimeo',
      videoId: '',
      title: '',
      description: '',
      transcript: '',
      uploadDate: '',
      poster: emptyMedia,
    },
  },
  Features: {
    label: 'Feature list',
    category: 'Text',
    description: 'Short items in columns, each with optional link and image.',
    defaults: { heading: '', intro: '', columns: '3', items: [] },
  },
  Stats: {
    label: 'Figures',
    category: 'Proof',
    description: 'Key figures. Link each to an approved fact.',
    defaults: { heading: '', items: [] },
  },
  Quotes: {
    label: 'Testimonials',
    category: 'Proof',
    description: 'Attributed quotes. Link each to an approved fact.',
    defaults: { heading: '', items: [] },
  },
  Citation: {
    label: 'Citation',
    category: 'Proof',
    description: 'One approved fact, quoted with its public source.',
    defaults: { factId: null },
  },
  Sources: {
    label: 'Sources',
    category: 'Proof',
    description: 'A list of the public sources behind approved facts.',
    defaults: { heading: 'Sources', items: [] },
  },
  Logos: {
    label: 'Client logos',
    category: 'Proof',
    description: 'Logos from Client records.',
    defaults: { heading: '', mode: 'all', order: 'default', clientIds: [] },
  },
  FAQ: {
    label: 'Questions and answers',
    category: 'Text',
    description: 'Visible questions and answers; can publish FAQ structured data.',
    defaults: { heading: '', items: [], structuredData: true },
  },
  Services: {
    label: 'Services',
    category: 'Records',
    description: 'Service records, all or chosen.',
    defaults: { heading: '', mode: 'all', order: 'default', serviceIds: [], limit: 12 },
  },
  Team: {
    label: 'Team',
    category: 'Records',
    description: 'Team Member records, all or chosen.',
    defaults: { heading: '', mode: 'all', order: 'default', memberIds: [], limit: 24 },
  },
  Contact: {
    label: 'Contact',
    category: 'Actions',
    description: 'Contact details from Site Settings and an optional enquiry form.',
    defaults: {
      heading: '',
      body: '',
      showDetails: true,
      form: true,
      submitLabel: 'Send',
      successMessage: 'Thank you. We will reply soon.',
    },
  },
  Steps: {
    label: 'Steps',
    category: 'Text',
    description: 'A numbered process or sequence.',
    defaults: { heading: '', intro: '', items: [] },
  },
  KeyAnswer: {
    label: 'Key answer',
    category: 'Text',
    description: 'A question answered directly in a few sentences, before the detail.',
    defaults: { question: '', answer: '', points: [], structuredData: true },
  },
  Summary: {
    label: 'Summary',
    category: 'Text',
    description: 'The main points in a short list, such as “In short”.',
    defaults: { heading: 'In short', points: [] },
  },
  Comparison: {
    label: 'Comparison table',
    category: 'Text',
    description: 'Options compared side by side in a table.',
    defaults: { heading: '', intro: '', caption: '', columns: [], rows: [] },
  },
  Pricing: {
    label: 'Pricing',
    category: 'Actions',
    description: 'Plans or packages with features and an action each.',
    defaults: { heading: '', intro: '', plans: [], note: '' },
  },
  Posts: {
    label: 'Blog posts',
    category: 'Records',
    description: 'Latest, featured, by category or chosen blog posts.',
    defaults: {
      heading: '',
      mode: 'latest',
      order: 'default',
      categoryId: null,
      postIds: [],
      limit: 3,
    },
  },
  Form: {
    label: 'Form',
    category: 'Actions',
    description: 'A form built under Enquiries → Forms.',
    defaults: { heading: '', body: '', formId: null },
  },
  Embed: {
    label: 'Embed',
    category: 'Media',
    description: 'A map, booking calendar, form, audio or design from a supported service.',
    defaults: { title: '', url: '', aspect: '16:9', caption: '' },
  },
  GlobalBlock: {
    label: 'Reusable block',
    category: 'Layout',
    description: 'Sections from a reusable block, edited once for every page.',
    defaults: { blockId: null },
  },
  Columns: {
    label: 'Columns',
    category: 'Layout',
    description: 'Two or three columns, each holding its own sections.',
    defaults: { layout: '1-1', align: 'start', first: [], second: [], third: [] },
  },
}
for (const definition of siteSectionSchemas)
  (sectionMeta as Record<string, unknown>)[definition.type] = {
    label: definition.label,
    category: definition.category,
    description: definition.description ?? '',
    thumbnail: definition.thumbnail,
    defaults: {
      ...definition.defaults,
      ...Object.fromEntries(Object.keys(definition.slots ?? {}).map((name) => [name, []])),
    },
    ...(definition.example === undefined ? {} : { example: definition.example }),
    ...(definition.variants?.length ? { variants: definition.variants } : {}),
  }
export const sectionTypes = Object.keys(sectionSchemas) as SectionType[]

// Sections that can open a page (Hero, and site sections that declare `opening`): with the page
// header hidden, the first one's heading is the page's h1 and its image leads the page.
const openings: Record<string, { heading: string; image?: string; action?: string }> = {
  Hero: { heading: 'heading', image: 'media', action: 'primary' },
  ...Object.fromEntries(
    siteSectionSchemas.flatMap((d) => (d.opening ? [[d.type, d.opening] as const] : [])),
  ),
}
export function openingOf(section: { type?: unknown; props?: unknown } | null | undefined) {
  const spec =
    section && typeof section.type === 'string' && Object.hasOwn(openings, section.type)
      ? openings[section.type]
      : null
  if (!spec) return null
  const props = (section!.props ?? {}) as Record<string, unknown>
  const media = spec.image ? (props[spec.image] as { image?: unknown } | null) : null
  const action = spec.action ? (props[spec.action] as { href?: unknown } | null) : null
  const heading = props[spec.heading]
  return {
    heading: typeof heading === 'string' ? heading : '',
    image: typeof media?.image === 'number' ? media.image : null,
    actionHref: typeof action?.href === 'string' ? action.href : '',
  }
}

// Page-level composer options. `pageHeader: hidden` lets the first section supply the page's h1
// when it is an opening section (openingOf).
export const rootProps = z
  .object({ pageHeader: z.enum(['default', 'hidden']).optional() })
  .passthrough()
export const compositionSchema = z
  .object({
    root: z.object({ props: rootProps.optional() }).passthrough(),
    content: z
      .array(
        z.discriminatedUnion(
          'type',
          sectionTypes.map((type) => sectionSchemas[type]) as unknown as [
            (typeof sectionSchemas)[SectionType],
            ...(typeof sectionSchemas)[SectionType][],
          ],
        ),
      )
      .max(60),
    // Puck emits an empty zones object even when nested drop zones are disabled.
    zones: z.object({}).strict().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const all = allSections(data.content as AnySection[])
    const ids = all.map((s) => s.props.id)
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: 'custom', message: 'Section IDs must be unique.' })
    if (all.length > maxSections)
      ctx.addIssue({ code: 'custom', message: `More than ${maxSections} sections in all.` })
    for (const problem of nestingProblems(data.content))
      ctx.addIssue({ code: 'custom', ...problem })
  })
export type Composition = { root: { props?: z.infer<typeof rootProps> }; content: AnySection[] }
export const emptyComposition: Composition = { root: { props: {} }, content: [] }
// Reusable blocks cannot contain other reusable blocks (no loops).
export const blockCompositionSchema = compositionSchema.superRefine((data, ctx) => {
  if (allSections(data.content as AnySection[]).some((s) => s.type === 'GlobalBlock'))
    ctx.addIssue({ code: 'custom', message: 'A reusable block cannot contain another one.' })
})
// Sections in a section's slots, in order (raw stored data is fine: anything else is skipped).
export function innerSections(section: unknown): unknown[] {
  if (!section || typeof section !== 'object') return []
  const { type, props } = section as { type?: unknown; props?: Record<string, unknown> }
  if (!props || typeof props !== 'object') return []
  return slotsOf(type).flatMap((name) => (Array.isArray(props[name]) ? props[name] : []))
}
// Every section, including those nested in containers at any depth, in reading order.
export function allSections(content: AnySection[]): AnySection[] {
  return (Array.isArray(content) ? content : []).flatMap((s) => [
    s,
    ...allSections(innerSections(s) as AnySection[]),
  ])
}
// The sections a visitor sees at `now`: those outside their schedule are left out, at any depth.
export function shownSections<T extends AnySection>(content: T[], now: number): T[] {
  return (Array.isArray(content) ? content : [])
    .filter((section) => shownAt(section, now))
    .map((section) => {
      const slots = slotsOf(section.type)
      if (!slots.length) return section
      const props = { ...(section.props as Record<string, unknown>) }
      for (const name of slots)
        if (Array.isArray(props[name])) props[name] = shownSections(props[name] as T[], now)
      return { ...section, props } as T
    })
}
// All sections of a page or block, nested ones included.
export const maxSections = 200
// Where nesting goes too deep, or Columns sit directly in Columns.
export function nestingProblems(
  content: unknown,
): { message: string; path: (string | number)[] }[] {
  const out: { message: string; path: (string | number)[] }[] = []
  const walk = (list: unknown, depth: number, parent: unknown, path: (string | number)[]) => {
    if (!Array.isArray(list)) return
    list.forEach((section, index) => {
      const at = [...path, index]
      const type = (section as { type?: unknown } | null)?.type
      if (depth > maxNesting)
        out.push({ message: `Sections can be nested at most ${maxNesting} deep.`, path: at })
      else if (parent === 'Columns' && type === 'Columns')
        out.push({ message: 'Columns cannot hold other columns.', path: at })
      for (const name of slotsOf(type))
        walk((section as { props?: Record<string, unknown> }).props?.[name], depth + 1, type, [
          ...at,
          'props',
          name,
        ])
    })
  }
  walk(content, 0, null, ['content'])
  return out
}

// Media IDs referenced anywhere in a composition (heroes, galleries, posters, feature images).
export function compositionMedia(composition: Composition): number[] {
  const found = new Set<number>()
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value && typeof value === 'object') {
      const v = value as Record<string, unknown>
      if ('image' in v && 'decorative' in v) {
        if (typeof v.image === 'number') found.add(v.image)
        if (typeof v.phoneImage === 'number') found.add(v.phoneImage)
      }
      Object.values(v).forEach(visit)
    }
  }
  composition.content.forEach((s) => visit(s.props))
  return [...found]
}
// The records a composition points to, by collection: images, facts, case studies, clients,
// services, people, posts, forms and reusable blocks, in any section (bespoke ones included, when
// they use the same prop names) at any depth. For checking that each still exists.
const referenceProps: Record<string, string> = {
  projectIds: 'case-studies',
  clientIds: 'clients',
  serviceIds: 'services',
  memberIds: 'team-members',
  postIds: 'posts',
  formId: 'forms',
  blockId: 'blocks',
  factId: 'approved-facts',
}
export function compositionReferences(composition: unknown): Record<string, number[]> {
  const found: Record<string, Set<number>> = {}
  const add = (collection: string, id: unknown) => {
    if (typeof id === 'number' && Number.isInteger(id) && id > 0)
      (found[collection] ??= new Set()).add(id)
  }
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit)
    if (!value || typeof value !== 'object') return
    const v = value as Record<string, unknown>
    if ('image' in v && 'decorative' in v) {
      add('media', v.image)
      add('media', v.phoneImage)
    }
    for (const [key, item] of Object.entries(v)) {
      const collection = referenceProps[key]
      if (collection) (Array.isArray(item) ? item : [item]).forEach((id) => add(collection, id))
      else visit(item)
    }
  }
  const content = (composition as { content?: unknown } | null)?.content
  allSections(Array.isArray(content) ? (content as AnySection[]) : []).forEach((s) =>
    visit(
      // Nested sections are visited on their own; skip the slots that hold them.
      Object.fromEntries(
        Object.entries((s.props ?? {}) as Record<string, unknown>).filter(
          ([name]) => !slotsOf(s.type).includes(name),
        ),
      ),
    ),
  )
  return Object.fromEntries(
    Object.entries(found).map(([collection, ids]) => [collection, [...ids].sort((a, b) => a - b)]),
  )
}
// A machine-readable description of every section, for AI tools composing pages.
export function sectionCatalog() {
  return sectionTypes.map((type) => ({
    type,
    ...sectionMeta[type],
    // Containers: the props that hold other sections (nested at most `maxNesting` deep, and never
    // Columns directly inside Columns).
    ...(slotsOf(type).length ? { slots: [...slotsOf(type)], maxNesting } : {}),
    // The stored version (_v) is set when saved, never by the author.
    props: z.toJSONSchema(
      (sectionSchemas[type].shape.props as z.ZodObject<z.ZodRawShape>).omit({ _v: true }),
    ),
  }))
}
