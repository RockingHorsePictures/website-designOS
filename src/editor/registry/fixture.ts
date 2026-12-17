import {
  compositionSchema,
  isSiteSection,
  motionPresets,
  sectionMeta,
  sectionTypes,
  type Composition,
} from './schema'

// The contract fixture page: every section a site can use, filled in, with the variants that look
// different, on one page. Contract tests render it at phone and desktop widths and check that
// every section appears and passes accessibility, keyboard and reduced-motion checks
// (tests/contract/contract.spec.ts), whatever the site's own content. A unit test fails when a
// registered section is missing from it.
//
// Design OS's sections are listed here. A site's own come from their definitions: `example`, and
// any `variants` (src/site/sections/schemas.ts), so `npm run section:new` adds them for you.
//
// Records are the caller's: an image, a form and a reusable block it created, by ID. Lists of
// records (projects, services, team, clients, posts) show whatever the site has.
// `fact`: a verified Approved Fact that can be cited, for Citation and Sources.
export type FixtureRecords = { image: number; form: number; block: number; fact?: number | null }

type Entry = { type: string; props: Record<string, unknown> }
const image = (id: number, alt = 'A sample image') => ({ image: id, alt, decorative: false })
const words = 'A sample paragraph with **bold** text and [a link](/).'
// Intro and Call to action take plain text, not Markdown.
const plain = 'A sample paragraph in plain text.'

function coreEntries({ image: picture, form, block, fact = null }: FixtureRecords): Entry[] {
  const media = image(picture)
  const link = (label: string) => ({ label, href: '/' })
  return [
    { type: 'Intro', props: { heading: 'Introduction', body: plain, style: 'plain' } },
    { type: 'Intro', props: { heading: 'Introduction on a panel', body: plain, style: 'surface' } },
    {
      type: 'Hero',
      props: {
        eyebrow: 'Eyebrow',
        heading: 'Hero, stacked',
        body: words,
        media,
        primary: link('Primary action'),
        secondary: link('Secondary action'),
        layout: 'stacked',
      },
    },
    {
      type: 'Hero',
      props: {
        eyebrow: '',
        heading: 'Hero, split',
        body: words,
        media,
        primary: link('Primary action'),
        secondary: { label: '', href: '' },
        layout: 'split',
      },
    },
    {
      type: 'Hero',
      props: {
        eyebrow: '',
        heading: 'Hero, on its image',
        body: words,
        media,
        primary: link('Primary action'),
        secondary: { label: '', href: '' },
        layout: 'background',
      },
    },
    {
      type: 'Text',
      props: {
        heading: 'Text',
        body: `${words}\n\n## A subheading\n\n- One\n- Two`,
        width: 'narrow',
      },
    },
    { type: 'Text', props: { heading: 'Wide text', body: words, width: 'wide' } },
    // Each entrance motion, which any section can have: with reduced motion, none of them may
    // move or hide anything.
    ...motionPresets
      .filter((motion) => motion !== 'none')
      .map((motion) => ({
        type: 'Text',
        props: { heading: `Text with motion: ${motion}`, body: words, width: 'narrow', motion },
      })),
    {
      type: 'TextMedia',
      props: {
        heading: 'Text and image',
        body: words,
        media,
        link: link('Read more'),
        mediaPosition: 'end',
      },
    },
    {
      type: 'TextMedia',
      props: {
        heading: 'Image first',
        body: words,
        media,
        link: { label: '', href: '' },
        mediaPosition: 'start',
      },
    },
    { type: 'Media', props: { media, caption: 'A caption', size: 'content' } },
    { type: 'Media', props: { media, caption: '', size: 'full' } },
    {
      type: 'Gallery',
      props: {
        heading: 'Gallery',
        items: [1, 2, 3].map((n) => ({
          media: image(picture, `Sample image ${n}`),
          caption: `Caption ${n}`,
        })),
      },
    },
    {
      type: 'Video',
      props: {
        heading: 'Video',
        provider: 'youtube',
        videoId: 'aqz-KE-bpKQ',
        title: 'A sample video',
        description: 'What the video shows.',
        transcript: 'What is said in the video.',
        uploadDate: '2026-01-01',
        poster: media,
      },
    },
    {
      type: 'Features',
      props: {
        heading: 'Features',
        intro: words,
        columns: '3',
        items: [1, 2, 3].map((n) => ({
          title: `Feature ${n}`,
          body: 'What it does.',
          link: n === 1 ? link('Learn more') : { label: '', href: '' },
          media: n === 1 ? media : { image: null, alt: '', decorative: false },
        })),
      },
    },
    {
      type: 'Stats',
      props: {
        heading: 'Stats',
        items: [
          { value: '12', label: 'Years', factId: null },
          { value: '300+', label: 'Projects', factId: null },
        ],
      },
    },
    {
      type: 'Quotes',
      props: {
        heading: 'Quotes',
        items: [
          {
            quote: 'A sample quote.',
            name: 'A Person',
            role: 'Role',
            organisation: 'Company',
            factId: null,
          },
        ],
      },
    },
    { type: 'Citation', props: { factId: fact } },
    { type: 'Sources', props: { heading: 'Sources', items: [{ factId: fact }] } },
    { type: 'Logos', props: { heading: 'Clients', mode: 'all', order: 'default', clientIds: [] } },
    {
      type: 'FAQ',
      props: {
        heading: 'Questions',
        items: [
          { question: 'A first question?', answer: 'Its answer.' },
          { question: 'A second question?', answer: words },
        ],
        structuredData: true,
      },
    },
    {
      type: 'Services',
      props: { heading: 'Services', mode: 'all', order: 'default', serviceIds: [], limit: 3 },
    },
    {
      type: 'Team',
      props: { heading: 'Team', mode: 'all', order: 'default', memberIds: [], limit: 3 },
    },
    {
      type: 'SelectedProjects',
      props: { heading: 'Work', mode: 'latest', order: 'default', projectIds: [], limit: 3 },
    },
    {
      type: 'Posts',
      props: {
        heading: 'Posts',
        mode: 'latest',
        order: 'default',
        categoryId: null,
        postIds: [],
        limit: 3,
      },
    },
    {
      type: 'Steps',
      props: {
        heading: 'Steps',
        intro: words,
        items: [1, 2, 3].map((n) => ({ title: `Step ${n}`, body: 'What happens.' })),
      },
    },
    {
      type: 'KeyAnswer',
      props: {
        question: 'A sample question?',
        answer: 'The direct answer in plain text, in a sentence or two.',
        points: [{ text: 'A first point' }, { text: 'A second point' }],
        structuredData: true,
      },
    },
    { type: 'Summary', props: { heading: 'In short', points: [{ text: 'A main point' }] } },
    {
      type: 'Comparison',
      props: {
        heading: 'Comparison',
        intro: words,
        caption: 'Two sample options compared',
        columns: [{ label: 'Option A' }, { label: 'Option B' }],
        rows: [
          { label: 'Price', cells: [{ value: 'Lower' }, { value: 'Higher' }] },
          { label: 'Support', cells: [{ value: 'Email' }, { value: 'Phone and email' }] },
        ],
      },
    },
    {
      type: 'Pricing',
      props: {
        heading: 'Pricing',
        intro: words,
        plans: [false, true].map((highlighted, n) => ({
          name: `Plan ${n + 1}`,
          price: `£${(n + 1) * 100}`,
          period: 'a month',
          description: 'Who it suits.',
          features: '- One\n- Two',
          link: link('Choose'),
          highlighted,
        })),
        note: 'Prices include VAT.',
      },
    },
    {
      type: 'CallToAction',
      props: { heading: 'Call to action', body: plain, label: 'Get in touch', href: '/' },
    },
    {
      type: 'Contact',
      props: {
        heading: 'Contact',
        body: words,
        showDetails: true,
        form: true,
        submitLabel: 'Send',
        successMessage: 'Thank you.',
      },
    },
    { type: 'Form', props: { heading: 'Form', body: words, formId: form } },
    {
      type: 'Embed',
      props: {
        title: 'A sample map',
        url: 'https://www.openstreetmap.org/export/embed.html',
        aspect: '16:9',
        caption: '',
      },
    },
    { type: 'GlobalBlock', props: { blockId: block } },
    {
      type: 'Columns',
      props: {
        layout: '1-1',
        align: 'start',
        first: [{ type: 'Text', props: { heading: 'First column', body: words, width: 'narrow' } }],
        second: [
          { type: 'Text', props: { heading: 'Second column', body: words, width: 'narrow' } },
        ],
        third: [],
      },
    },
  ]
}

// A site's own sections: each example and variant, over its defaults.
function siteEntries(): Entry[] {
  return sectionTypes.filter(isSiteSection).flatMap((type) => {
    const meta = sectionMeta[type]
    return [meta.example, ...(meta.variants ?? [])]
      .filter((sample): sample is Record<string, unknown> => Boolean(sample))
      .map((sample) => ({ type, props: { ...meta.defaults, ...sample } }))
  })
}

// Site sections that have nothing for the fixture (no example): add one.
export const sectionsWithoutSamples = () =>
  sectionTypes.filter(isSiteSection).filter((type) => !sectionMeta[type].example)

// The fixture as a page composition: each top-level section gets the anchor `fixture-<n>`, so
// tests can find it, and nested sections get IDs of their own.
export function contractFixture(records: FixtureRecords): Composition {
  let n = 0
  const ids = (entry: Entry, top: boolean): Entry => {
    n += 1
    const props: Record<string, unknown> = { ...entry.props, id: `fixture-${n}` }
    if (top) props.anchor = `fixture-${n}`
    for (const [key, value] of Object.entries(props))
      if (Array.isArray(value) && value.every((v) => v && typeof v === 'object' && 'type' in v))
        props[key] = (value as Entry[]).map((child) => ids(child, false))
    return { type: entry.type, props }
  }
  const content = [...coreEntries(records), ...siteEntries()].map((entry) => ids(entry, true))
  return compositionSchema.parse({ root: { props: {} }, content }) as Composition
}
