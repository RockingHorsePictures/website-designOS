import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// A site with its own container section, as a bespoke design would add it: Tabs, whose panels
// hold other sections (`slots`), at version 2 (version 1 called the heading `title`).
vi.mock('../../src/site/sections/schemas', async () => {
  const { defineSectionSchema, short } = await import('../../src/editor/registry/define')
  return {
    siteSectionSchemas: [
      defineSectionSchema({
        type: 'Tabs',
        version: 2,
        migrate: (props) => {
          const { title, ...rest } = props
          return { ...rest, heading: title }
        },
        label: 'Tabs',
        category: 'Layout',
        schema: { heading: short },
        defaults: { heading: '' },
        slots: { panels: 'Panels' },
      }),
    ],
  }
})
vi.mock('../../src/site/sections', async () => {
  const { siteSectionSchemas } = await import('../../src/site/sections/schemas')
  return {
    siteSections: [
      {
        ...siteSectionSchemas[0],
        fields: () => ({ heading: { type: 'text', label: 'Heading' } }),
        render: ({
          props,
          ctx,
        }: {
          props: { heading: string }
          ctx: { slot?: (name: string) => unknown }
        }) =>
          createElement(
            'div',
            { className: 'tabs' },
            createElement('p', null, props.heading),
            ctx.slot?.('panels') as never,
          ),
      },
    ],
  }
})

const { allSections, compositionSchema, blockCompositionSchema, maxNesting, sectionMeta, slotsOf } =
  await import('../../src/editor/registry/schema')
const { readComposition, diagnoseComposition, repairSection } =
  await import('../../src/editor/registry/diagnose')
const { upcastComposition } = await import('../../src/editor/registry/versions')
const { compositionSections } = await import('../../src/cms/section-locks')
const { describeIssue } = await import('../../src/editor/registry/issues')
const { checkSiteSection, defineSectionSchema, short } =
  await import('../../src/editor/registry/define')
const { SectionView } = await import('../../src/components/sections')

let n = 0
const intro = (heading = 'Hello') => ({
  type: 'Intro',
  props: { id: `s${++n}`, heading, body: '', style: 'plain' },
})
const columns = (first: unknown[], second: unknown[] = []) => ({
  type: 'Columns',
  props: { id: `s${++n}`, layout: '1-1', align: 'start', first, second, third: [] },
})
const tabs = (panels: unknown[], heading = 'Tabs') => ({
  type: 'Tabs',
  props: { id: `s${++n}`, heading, panels, _v: 2 },
})
const page = (...content: unknown[]) => ({ root: { props: {} }, content })

describe('nesting sections', () => {
  it('lets site sections declare slots, which hold any sections', () => {
    expect(slotsOf('Tabs')).toEqual(['panels'])
    expect(slotsOf('Columns')).toEqual(['first', 'second', 'third'])
    expect(slotsOf('Intro')).toEqual([])
    expect((sectionMeta as Record<string, { defaults: unknown }>).Tabs.defaults).toMatchObject({
      heading: '',
      panels: [],
    })
    // Tabs › Columns › Intro, and Columns › Tabs › Columns › Intro (three deep).
    const deep = page(tabs([columns([intro()])]), columns([tabs([columns([intro('Deep')])])]))
    expect(compositionSchema.safeParse(deep).success).toBe(true)
    expect(allSections(deep.content as never).map((s) => s.type)).toEqual([
      'Tabs',
      'Columns',
      'Intro',
      'Columns',
      'Tabs',
      'Columns',
      'Intro',
    ])
  })

  it(`refuses nesting more than ${maxNesting} deep, and Columns directly in Columns`, () => {
    const tooDeep = page(tabs([tabs([tabs([tabs([intro()])])])]))
    const result = compositionSchema.safeParse(tooDeep)
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => i.message)).toContain(
      `Sections can be nested at most ${maxNesting} deep.`,
    )
    const narrow = compositionSchema.safeParse(page(columns([columns([intro()])])))
    expect(narrow.error?.issues.map((i) => i.message)).toContain(
      'Columns cannot hold other columns.',
    )
    // With a container between them they are fine: the design decides the widths.
    expect(compositionSchema.safeParse(page(columns([tabs([columns([intro()])])]))).success).toBe(
      true,
    )
  })

  it('checks IDs, and reusable blocks, at every depth', () => {
    const a = intro()
    const twice = page(tabs([columns([a])]), a)
    expect(compositionSchema.safeParse(twice).success).toBe(false)
    const block = page(tabs([columns([{ type: 'GlobalBlock', props: { id: 'g', blockId: 1 } }])]))
    expect(compositionSchema.safeParse(block).success).toBe(true)
    expect(blockCompositionSchema.safeParse(block).success).toBe(false)
    const diagnosis = diagnoseComposition(block, 'blocks')
    expect(diagnosis.state === 'invalid' && diagnosis.sections[0].problems).toEqual([
      'A reusable block cannot contain another reusable block.',
    ])
  })

  it('shows what it can of a page nested too deep, and says why the rest is skipped', () => {
    const deepest = intro('Too deep')
    // Tabs › Tabs › Tabs › Tabs is three deep; the Intro inside the fourth is one too many.
    const stored = page(intro('Top'), tabs([tabs([tabs([tabs([deepest]), intro('Kept')])])]))
    const { composition, skipped } = readComposition(stored)
    const types = allSections(composition.content).map((s) =>
      s.type === 'Intro' ? s.props.heading : s.type,
    )
    expect(types).toEqual(['Top', 'Tabs', 'Tabs', 'Tabs', 'Tabs', 'Kept'])
    expect(skipped).toEqual([
      {
        index: 1,
        type: 'Intro (in Tabs)',
        problems: [`Sections can be nested at most ${maxNesting} deep.`],
      },
    ])
    const diagnosis = diagnoseComposition(stored)
    expect(diagnosis.state).toBe('invalid')
    if (diagnosis.state === 'invalid') {
      expect(diagnosis.structure).toEqual([])
      expect(diagnosis.sections).toMatchObject([
        { index: 1, problems: [`Sections can be nested at most ${maxNesting} deep.`] },
      ])
    }
  })

  it('repairs, upcasts, locks and describes sections at any depth', () => {
    // Saved before Tabs version 2, two deep: upcast where it sits.
    const old = { type: 'Tabs', props: { id: 'old', title: 'Before' } }
    const up = upcastComposition(page(columns([tabs([old])]))) as ReturnType<typeof page>
    const inner = allSections(up.content as never).find((s) => s.props.id === 'old')
    expect(inner?.props).toMatchObject({ heading: 'Before', _v: 2 })
    // An invalid setting deep inside is reset to its starting value.
    const bad = { ...intro(), props: { ...intro().props, style: 'loud' } }
    const fixed = repairSection(columns([tabs([bad])]))
    expect(fixed && compositionSchema.safeParse(page(fixed)).success).toBe(true)
    // Locks and activity see every section.
    const nested = page(tabs([columns([intro('Locked')])]))
    expect(compositionSections(nested).map((s) => s.type)).toEqual(['Tabs', 'Columns', 'Intro'])
    // Problems name the section they are in.
    const issue = { path: ['content', 0, 'props', 'panels', 0, 'props', 'first', 0], message: 'x' }
    expect(describeIssue({ ...issue, path: [...issue.path, 'props', 'heading'] }, nested)).toMatch(
      /^Introduction section “Locked”/,
    )
  })

  it('renders a container’s slots with the sections inside', () => {
    const html = renderToStaticMarkup(
      createElement(SectionView, {
        section: tabs([intro('Inside')], 'Outer') as never,
        ctx: { data: { site: {} } as never, headingLevel: 2, editing: false },
      }),
    )
    expect(html).toContain('<div class="tabs"><p>Outer</p>')
    expect(html).toContain('Inside')
  })

  it('refuses slots that clash with props or reserved names', () => {
    const define = (slots: Record<string, string>, schema = { heading: short }) =>
      defineSectionSchema({
        type: 'Panel',
        version: 1,
        label: 'Panel',
        category: 'Layout',
        schema,
        defaults: { heading: '' },
        slots,
      })
    expect(() => checkSiteSection(define({ heading: 'Heading' }), new Set())).toThrow(/also a prop/)
    expect(() => checkSiteSection(define({ anchor: 'Anchor' }), new Set())).toThrow(/reserved/)
    expect(() => checkSiteSection(define({ Panels: 'Panels' }), new Set())).toThrow(/camelCase/)
    expect(() => checkSiteSection(define({ panels: ' ' }), new Set())).toThrow(/label/)
    expect(() => checkSiteSection(define({ panels: 'Panels' }), new Set())).not.toThrow()
  })
})
