import { listingOrderOptions } from '../../lib/ordering'
import type { ComponentConfig, Config, Field, Fields } from '@puckeditor/core'
import type { Theme } from '../../payload-types'
import { tokenStyle } from '../../design-system/tokens'
import { typographyStyle } from '../../design-system/typography'
import { CustomFonts } from '../../design-system/CustomFonts'
import {
  rendererFor,
  type SectionContext,
  type SectionData,
  type MediaSummary,
  type ProjectSummary,
  type ServiceSummary,
  type PersonSummary,
  type ClientSummary,
  type ContactDetails,
  type PostSummary,
  MotionWrap,
} from '../../components/sections'
import type { PublicForm } from '../../lib/form-definitions'
import { siteSections } from '../../site/sections'
import { parseVideo } from '../../lib/urls'
import { showOptions, type Appearance } from '../../lib/appearance'
import type { Schedule } from '../../lib/schedule'
import type { PublicSource } from '../../lib/public-facts'
import { ScheduleField } from '../ScheduleField'
import {
  AnchorField,
  body,
  dateField,
  heading,
  idPicker,
  link,
  linkDestination,
  mediaField,
  options,
  selectRecord,
} from './fields'
import {
  appearance,
  motionPresets,
  sectionMeta,
  sectionTypes,
  slotsOf,
  type AnySection,
  type SectionProps,
  type SectionType,
} from './schema'

// Records the composer can reference. Loaded by the authenticated editor page.
export type EditorData = {
  projects: ProjectSummary[]
  services: ServiceSummary[]
  team: PersonSummary[]
  clients: ClientSummary[]
  media: MediaSummary[]
  // Verified facts; those that can be cited carry their public source (src/lib/public-facts.ts).
  facts: { id: number; statement: string; source?: PublicSource | null }[]
  contact: ContactDetails
  posts: PostSummary[]
  categories: { id: number; title: string }[]
  forms: (PublicForm & { title: string })[]
  blocks: { id: number; title: string; content: AnySection[] }[]
  locale?: string
  // What each of the site's own sections loaded (src/site/sections), by section type.
  site?: Record<string, unknown>
}

type Props = { [T in SectionType]: SectionProps<T> }
export function sectionFields(data: EditorData): { [T in SectionType]: Fields<Props[T]> } {
  const facts = selectRecord(
    'Supporting approved fact',
    data.facts.map((f) => ({ id: f.id, label: f.statement.slice(0, 80) })),
    'None: needs evidence',
  )
  // Only facts that can be cited, for the sections that show them to visitors.
  const citable = selectRecord(
    'Approved fact (verified, can be cited)',
    data.facts.filter((f) => f.source).map((f) => ({ id: f.id, label: f.statement.slice(0, 80) })),
    'Choose a fact',
  )
  const media = (label = 'Image') => mediaField(label)
  return {
    Intro: {
      heading,
      body: { type: 'textarea', label: 'Text' },
      style: {
        label: 'Style',
        type: 'select',
        options: options([
          ['plain', 'Plain'],
          ['surface', 'Surface'],
        ]),
      },
    },
    CallToAction: {
      heading,
      body: { type: 'textarea', label: 'Text' },
      label: { type: 'text', label: 'Link label' },
      href: linkDestination('Link destination'),
    },
    SelectedProjects: {
      heading,
      mode: {
        label: 'Which projects',
        type: 'select',
        options: options([
          ['latest', 'Latest'],
          ['featured', 'Featured'],
          ['manual', 'Choose projects'],
        ]),
      },
      order: orderField,
      projectIds: idPicker(
        'Case studies',
        data.projects.map((p) => ({ id: p.id, label: p.title })),
      ),
      limit: { type: 'number', label: 'How many projects', min: 1, max: 24 },
    },
    Hero: {
      eyebrow: { type: 'text', label: 'Small line above the heading' },
      heading,
      body: body(),
      media: media(),
      primary: link('Main action'),
      secondary: link('Second action'),
      layout: {
        label: 'Layout',
        type: 'select',
        options: options([
          ['stacked', 'Stacked'],
          ['split', 'Side by side'],
          ['background', 'Image behind text'],
        ]),
      },
    },
    Text: {
      heading,
      body: body(),
      width: {
        label: 'Width',
        type: 'select',
        options: options([
          ['narrow', 'Reading width'],
          ['wide', 'Wide'],
        ]),
      },
    },
    TextMedia: {
      heading,
      body: body(),
      media: media(),
      link: link('Link'),
      mediaPosition: {
        label: 'Image position',
        type: 'select',
        options: options([
          ['end', 'Image after text'],
          ['start', 'Image before text'],
        ]),
      },
    },
    Media: {
      media: media(),
      caption: { type: 'text', label: 'Caption' },
      size: {
        label: 'Size',
        type: 'select',
        options: options([
          ['content', 'Text width'],
          ['wide', 'Wide'],
          ['full', 'Full width'],
        ]),
      },
    },
    Gallery: {
      heading,
      items: {
        type: 'array',
        label: 'Images',
        max: 48,
        arrayFields: { media: media(), caption: { type: 'text', label: 'Caption' } },
        defaultItemProps: { media: { image: null, alt: '', decorative: false }, caption: '' },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.caption || `Image ${(i ?? 0) + 1}`,
      },
    },
    Video: {
      heading,
      provider: {
        label: 'Video service',
        type: 'select',
        options: options([
          ['vimeo', 'Vimeo'],
          ['youtube', 'YouTube'],
        ]),
      },
      videoId: {
        type: 'text',
        label: 'Video link or ID (paste the YouTube or Vimeo address)',
      },
      title: { type: 'text', label: 'Video title' },
      description: body('Description'),
      transcript: { type: 'textarea', label: 'Transcript / accessible alternative' },
      uploadDate: dateField('Upload date'),
      poster: media('Poster image'),
    },
    Features: {
      heading,
      intro: body('Introduction'),
      columns: {
        label: 'Columns',
        type: 'select',
        options: options([
          ['2', 'Two'],
          ['3', 'Three'],
          ['4', 'Four'],
        ]),
      },
      items: {
        type: 'array',
        label: 'Items',
        max: 24,
        arrayFields: {
          title: { type: 'text', label: 'Title' },
          body: body(),
          link: link('Link'),
          media: media(),
        },
        defaultItemProps: {
          title: '',
          body: '',
          link: { label: '', href: '' },
          media: { image: null, alt: '', decorative: false },
        },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.title || `Item ${(i ?? 0) + 1}`,
      },
    },
    Stats: {
      heading,
      items: {
        type: 'array',
        label: 'Figures',
        max: 12,
        arrayFields: {
          value: { type: 'text', label: 'Figure' },
          label: { type: 'text', label: 'What it measures' },
          factId: facts,
        },
        defaultItemProps: { value: '', label: '', factId: null },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.value || `Figure ${(i ?? 0) + 1}`,
      },
    },
    Quotes: {
      heading,
      items: {
        type: 'array',
        label: 'Quotes',
        max: 12,
        arrayFields: {
          quote: { type: 'textarea', label: 'Quote (exact words, with permission)' },
          name: { type: 'text', label: 'Name' },
          role: { type: 'text', label: 'Role' },
          organisation: { type: 'text', label: 'Organisation' },
          factId: facts,
        },
        defaultItemProps: { quote: '', name: '', role: '', organisation: '', factId: null },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.name || `Quote ${(i ?? 0) + 1}`,
      },
    },
    Citation: { factId: citable },
    Sources: {
      heading,
      items: {
        type: 'array',
        label: 'Sources',
        max: 30,
        arrayFields: { factId: citable },
        defaultItemProps: { factId: null },
        getItemSummary: (item: { factId?: number | null }, i?: number) =>
          data.facts.find((f) => f.id === item.factId)?.source?.title || `Source ${(i ?? 0) + 1}`,
      },
    },
    Logos: {
      heading,
      mode: {
        label: 'Which clients',
        type: 'select',
        options: options([
          ['all', 'All clients'],
          ['manual', 'Choose clients'],
        ]),
      },
      order: orderField,
      clientIds: idPicker(
        'Clients',
        data.clients.map((c) => ({ id: c.id, label: c.name })),
      ),
    },
    FAQ: {
      heading,
      items: {
        type: 'array',
        label: 'Questions',
        max: 40,
        arrayFields: {
          question: { type: 'text', label: 'Question' },
          answer: body('Answer'),
        },
        defaultItemProps: { question: '', answer: '' },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.question || `Question ${(i ?? 0) + 1}`,
      },
      structuredData: {
        type: 'radio',
        label: 'Publish as FAQ structured data',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
    },
    Services: {
      heading,
      mode: {
        label: 'Which services',
        type: 'select',
        options: options([
          ['all', 'All services'],
          ['manual', 'Choose services'],
        ]),
      },
      order: orderField,
      serviceIds: idPicker(
        'Services',
        data.services.map((s) => ({ id: s.id, label: s.title })),
      ),
      limit: { type: 'number', label: 'How many services', min: 1, max: 48 },
    },
    Team: {
      heading,
      mode: {
        label: 'Who to show',
        type: 'select',
        options: options([
          ['all', 'Everyone active'],
          ['manual', 'Choose people'],
        ]),
      },
      order: orderField,
      memberIds: idPicker(
        'People',
        data.team.map((p) => ({ id: p.id, label: `${p.name} (${p.role})` })),
      ),
      limit: { type: 'number', label: 'How many people', min: 1, max: 100 },
    },
    Contact: {
      heading,
      body: body(),
      showDetails: {
        type: 'radio',
        label: 'Show email, phone and address from Site Settings',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
      form: {
        type: 'radio',
        label: 'Include an enquiry form',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
      submitLabel: { type: 'text', label: 'Button label' },
      successMessage: { type: 'text', label: 'Message after sending' },
    },
    Steps: {
      heading,
      intro: body('Introduction'),
      items: {
        type: 'array',
        label: 'Steps',
        max: 12,
        arrayFields: { title: { type: 'text', label: 'Step' }, body: body() },
        defaultItemProps: { title: '', body: '' },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.title || `Step ${(i ?? 0) + 1}`,
      },
    },
    KeyAnswer: {
      question: { type: 'text', label: 'Question (the heading)', contentEditable: true },
      answer: { type: 'textarea', label: 'Answer: say it directly, in about 40–60 words' },
      points: {
        type: 'array',
        label: 'Key points (optional)',
        max: 8,
        arrayFields: { text: { type: 'text', label: 'Point' } },
        defaultItemProps: { text: '' },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.text || `Point ${(i ?? 0) + 1}`,
      },
      structuredData: {
        type: 'radio',
        label: 'Include in the page’s FAQ structured data',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
    },
    Summary: {
      heading,
      points: {
        type: 'array',
        label: 'Points',
        max: 12,
        arrayFields: { text: { type: 'text', label: 'Point' } },
        defaultItemProps: { text: '' },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.text || `Point ${(i ?? 0) + 1}`,
      },
    },
    Comparison: {
      heading,
      intro: body('Introduction'),
      caption: { type: 'text', label: 'What the table compares (read out by screen readers)' },
      columns: {
        type: 'array',
        label: 'Columns: the options compared',
        max: 6,
        arrayFields: { label: { type: 'text', label: 'Option' } },
        defaultItemProps: { label: '' },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.label || `Option ${(i ?? 0) + 1}`,
      },
      rows: {
        type: 'array',
        label: 'Rows: what is compared',
        max: 40,
        arrayFields: {
          label: { type: 'text', label: 'Row heading' },
          cells: {
            type: 'array',
            label: 'Values, one per option, in column order',
            max: 6,
            arrayFields: { value: { type: 'text', label: 'Value' } },
            defaultItemProps: { value: '' },
            getItemSummary: (item: Record<string, string>, i?: number) =>
              item.value || `Value ${(i ?? 0) + 1}`,
          },
        },
        defaultItemProps: { label: '', cells: [] },
        getItemSummary: (item: Record<string, unknown>, i?: number) =>
          (item.label as string) || `Row ${(i ?? 0) + 1}`,
      },
    },
    Pricing: {
      heading,
      intro: body('Introduction'),
      plans: {
        type: 'array',
        label: 'Plans',
        max: 6,
        arrayFields: {
          name: { type: 'text', label: 'Plan name' },
          price: { type: 'text', label: 'Price (e.g. £49)' },
          period: { type: 'text', label: 'Period (e.g. per month)' },
          description: body('Description'),
          features: { type: 'textarea', label: 'Features (one per line)' },
          link: link('Button'),
          highlighted: {
            type: 'radio',
            label: 'Highlight this plan',
            options: [
              { label: 'No', value: false },
              { label: 'Yes', value: true },
            ],
          },
        },
        defaultItemProps: {
          name: '',
          price: '',
          period: '',
          description: '',
          features: '',
          link: { label: '', href: '' },
          highlighted: false,
        },
        getItemSummary: (item: Record<string, string>, i?: number) =>
          item.name || `Plan ${(i ?? 0) + 1}`,
      },
      note: body('Small print'),
    },
    Posts: {
      heading,
      mode: {
        label: 'Which posts',
        type: 'select',
        options: options([
          ['latest', 'Latest'],
          ['featured', 'Featured'],
          ['category', 'From a category'],
          ['manual', 'Choose posts'],
        ]),
      },
      order: orderField,
      categoryId: selectRecord(
        'Category',
        data.categories.map((c) => ({ id: c.id, label: c.title })),
        'Any category',
      ),
      postIds: idPicker(
        'Posts',
        data.posts.map((p) => ({ id: p.id, label: p.title })),
      ),
      limit: { type: 'number', label: 'How many posts', min: 1, max: 24 },
    },
    Form: {
      heading,
      body: body(),
      formId: selectRecord(
        'Form',
        data.forms.map((f) => ({ id: Number(f.id), label: f.title })),
        'Choose a form',
      ),
    },
    Embed: {
      title: { type: 'text', label: 'Title (describes the content for screen readers)' },
      url: {
        type: 'text',
        label:
          'Embed link (Google Maps, Calendly, Cal.com, Spotify, SoundCloud, Typeform, Google Forms, Airtable, Loom, Figma, CodePen)',
      },
      aspect: {
        label: 'Shape',
        type: 'select',
        options: options([
          ['16:9', 'Wide (16:9)'],
          ['4:3', 'Standard (4:3)'],
          ['1:1', 'Square'],
          ['tall', 'Tall (forms, calendars)'],
        ]),
      },
      caption: { type: 'text', label: 'Caption' },
    },
    GlobalBlock: {
      blockId: selectRecord(
        'Reusable block',
        data.blocks.map((b) => ({ id: b.id, label: b.title })),
        'Choose a block',
      ),
    },
    Columns: {
      layout: {
        label: 'Column layout',
        type: 'select',
        options: options([
          ['1-1', 'Two equal columns'],
          ['2-1', 'Wide + narrow'],
          ['1-2', 'Narrow + wide'],
          ['1-1-1', 'Three columns'],
        ]),
      },
      align: {
        label: 'Vertical alignment',
        type: 'select',
        options: options([
          ['start', 'Align to top'],
          ['center', 'Centre vertically'],
        ]),
      },
      first: { type: 'slot', label: 'First column', disallow: ['Columns'] },
      second: { type: 'slot', label: 'Second column', disallow: ['Columns'] },
      third: { type: 'slot', label: 'Third column (three-column layout)', disallow: ['Columns'] },
    },
  } as unknown as { [T in SectionType]: Fields<Props[T]> }
}
// Every section can choose a code-defined entrance animation.
// Order for list sections (ignored when records are chosen by hand: that order is kept).
const orderField: Field = {
  type: 'select',
  label: 'Order',
  options: [
    { label: 'Site default (Site Settings → Listing order)', value: 'default' },
    ...listingOrderOptions,
  ],
}
// What each entrance animation does, as editors see it (styles: src/styles/proof.css).
const motionLabels: Record<(typeof motionPresets)[number], string> = {
  none: 'None',
  fade: 'Fade',
  rise: 'Rise',
  zoom: 'Zoom',
  slide: 'Slide',
  stagger: 'One part after another',
  scroll: 'Rise with scrolling',
}
const motionField: Field = {
  type: 'select',
  label: 'Entrance animation',
  options: motionPresets.map((m) => ({ value: m, label: motionLabels[m] })),
}

// Tone, spacing and screens, from the lists in code (src/lib/appearance.ts, src/site/appearance.ts).
const appearanceField: Field = {
  type: 'object',
  label: 'Appearance',
  objectFields: {
    tone: { type: 'select', label: 'Background', options: appearance.tones },
    spacing: { type: 'select', label: 'Spacing', options: appearance.spacing },
    show: { type: 'select', label: 'Show on', options: showOptions },
  },
}

const anchorField: Field = {
  type: 'custom',
  label: 'Anchor name',
  render: ({ value, onChange, readOnly }) => (
    <AnchorField value={value as string} onChange={onChange} readOnly={readOnly} />
  ),
}

// When visitors see the section (src/lib/schedule.ts).
const scheduleField: Field = {
  type: 'custom',
  label: 'Schedule',
  render: ({ value, onChange, readOnly }) => (
    <ScheduleField value={value as Schedule} onChange={onChange} readOnly={readOnly} />
  ),
}

export function editorSectionData(data: EditorData): SectionData {
  return {
    media: Object.fromEntries(data.media.map((m) => [m.id, m])),
    projects: data.projects,
    services: data.services,
    team: data.team,
    clients: data.clients,
    contact: data.contact,
    posts: data.posts,
    forms: Object.fromEntries(data.forms.map((f) => [Number(f.id), f])),
    blocks: Object.fromEntries(data.blocks.map((b) => [b.id, b.content])),
    facts: Object.fromEntries(
      data.facts.flatMap((f) =>
        f.source ? [[f.id, { id: f.id, statement: f.statement, source: f.source }]] : [],
      ),
    ),
    locale: data.locale,
    site: data.site ?? {},
    // The composer shows workspace images, which may not be released yet.
    privateMedia: true,
  }
}

// Fields for every section: Design OS's and the site's own (src/site/sections).
export function allSectionFields(data: EditorData): Record<string, Record<string, Field>> {
  const site = { ...data, site: data.site ?? {} }
  return {
    ...(sectionFields(data) as unknown as Record<string, Record<string, Field>>),
    ...Object.fromEntries(
      siteSections.map((definition) => [
        definition.type,
        {
          ...(definition.fields(site) as Record<string, Field>),
          // A container's slots: drop zones for other sections.
          ...Object.fromEntries(
            Object.entries(definition.slots ?? {}).map(([name, label]) => [
              name,
              { type: 'slot', label } as Field,
            ]),
          ),
        },
      ]),
    ),
  }
}

// Fields that only matter for some settings are hidden for the others (their values are kept):
// chosen records only when choosing by hand, ordering only when not, a category only for
// category lists. Mirrors pick() in src/components/sections.
type Props_ = Record<string, unknown>
const manual = (p: Props_) => p.mode === 'manual'
const chosenBy = (ids: string) => ({ [ids]: (p: Props_) => !manual(p), order: manual })
export const hiddenFields: Partial<Record<SectionType, Record<string, (p: Props_) => boolean>>> = {
  SelectedProjects: chosenBy('projectIds'),
  Logos: chosenBy('clientIds'),
  Services: chosenBy('serviceIds'),
  Team: chosenBy('memberIds'),
  Posts: { ...chosenBy('postIds'), categoryId: (p) => p.mode !== 'category' },
}

export function createPuckConfig(data: EditorData, theme: Theme): Config<Props> {
  const fields = allSectionFields(data)
  const ctx: SectionContext = { data: editorSectionData(data), headingLevel: 2, editing: true }
  const components = Object.fromEntries(
    sectionTypes.map((type) => {
      const render = rendererFor(type)!
      const component: ComponentConfig<Props[typeof type]> = {
        label: sectionMeta[type].label,
        fields: {
          ...fields[type],
          motion: motionField,
          anchor: anchorField,
          appearance: appearanceField,
          schedule: scheduleField,
        } as Fields<Props[typeof type]>,
        defaultProps: sectionMeta[type].defaults as Props[typeof type],
        // A pasted YouTube or Vimeo address becomes the video's ID and service.
        resolveData:
          type === 'Video'
            ? (data: { props: Record<string, unknown> }) => {
                const video = parseVideo(String(data.props.videoId || ''))
                return video
                  ? {
                      ...data,
                      props: { ...data.props, provider: video.provider, videoId: video.id },
                    }
                  : data
              }
            : undefined,
        resolveFields: hiddenFields[type]
          ? (data, { fields }) =>
              Object.fromEntries(
                Object.entries(fields).map(([name, field]) => [
                  name,
                  hiddenFields[type]![name]?.(data.props as Props_)
                    ? { ...field, visible: false }
                    : field,
                ]),
              ) as typeof fields
          : undefined,
        render: (props: Record<string, unknown>) => {
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { id, puck, editMode, motion, anchor, appearance, schedule, ...rest } = props
          // Puck passes a container's slots as components that render editable drop zones.
          const slot = slotsOf(type).length
            ? (name: string) => {
                const Zone = rest[name] as React.ComponentType
                return typeof Zone === 'function' ? <Zone /> : null
              }
            : undefined
          return (
            <MotionWrap
              motion={motion as string}
              anchor={anchor as string}
              appearance={appearance as Appearance}
              schedule={schedule as Schedule}
              editing
            >
              {render({ props: rest, ctx: slot ? { ...ctx, slot } : ctx })}
            </MotionWrap>
          )
        },
      }
      return [type, component]
    }),
  ) as Config<Props>['components']
  const categories: Record<string, { title: string; components: SectionType[] }> = {}
  for (const type of sectionTypes) {
    const category = sectionMeta[type].category
    ;(categories[category] ||= { title: category, components: [] }).components.push(type)
  }
  const root = {
    fields: {
      pageHeader: {
        type: 'radio',
        label: 'Page header',
        options: [
          { label: 'Show page title and summary', value: 'default' },
          {
            label: 'Hide (the first section, such as a Hero, provides the main heading)',
            value: 'hidden',
          },
        ],
      },
    },
    defaultProps: { pageHeader: 'default' },
    render: ({ children }: { children?: React.ReactNode }) => (
      <div className="site-typography" style={{ ...tokenStyle(theme), ...typographyStyle(theme) }}>
        <CustomFonts theme={theme} />
        {children}
      </div>
    ),
  } as unknown as Config<Props>['root']
  return { root, categories, components }
}
