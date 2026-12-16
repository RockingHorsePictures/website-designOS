import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// A site with its own section (src/site/sections), as a bespoke site would add it: Awards,
// version 2, which renamed `title` (version 1) to `heading`, and loads the awards it lists.
vi.mock('../../src/site/sections/schemas', async () => {
  const { defineSectionSchema, short, idList } = await import('../../src/editor/registry/define')
  return {
    siteSectionSchemas: [
      defineSectionSchema({
        type: 'Awards',
        version: 2,
        migrate: (props, from) => {
          if (from !== 1) throw new Error(`no step from ${from}`)
          const { title, ...rest } = props
          return { ...rest, heading: title }
        },
        label: 'Awards',
        category: 'Proof',
        description: 'Awards the company has won.',
        schema: { heading: short, awardIds: idList() },
        defaults: { heading: '', awardIds: [] },
      }),
    ],
  }
})
vi.mock('../../src/site/sections', async () => {
  const { siteSectionSchemas } = await import('../../src/site/sections/schemas')
  const { defineSection } = await import('../../src/editor/registry/define-section')
  type Award = { id: number; name: string }
  return {
    siteSections: [
      defineSection({
        ...(siteSectionSchemas[0] as never as {
          type: 'Awards'
          version: number
          label: string
          category: 'Proof'
          schema: {
            heading: import('zod').ZodString
            awardIds: import('zod').ZodArray<import('zod').ZodNumber>
          }
          defaults: { heading: string; awardIds: number[] }
        }),
        fields: (data) => ({
          heading: { type: 'text', label: 'Heading' },
          awardIds: {
            type: 'select',
            label: 'Awards',
            options: ((data.site.Awards as Award[]) || []).map((a) => ({
              label: a.name,
              value: a.id,
            })),
          },
        }),
        load: async ({ find }) => (await find({ collection: 'awards' })).docs as Award[],
        render: ({ props, data }) =>
          createElement(
            'section',
            { className: 'awards' },
            createElement('h2', null, props.heading),
            createElement(
              'ul',
              null,
              (data || [])
                .filter((a) => props.awardIds.includes(a.id))
                .map((a) => createElement('li', { key: a.id }, a.name)),
            ),
          ),
      }),
    ],
  }
})

const awards = (id: string, props: Record<string, unknown>) => ({
  type: 'Awards',
  props: { id, ...props },
})

describe("a site's own sections", () => {
  it('are stored, validated, catalogued and versioned like Design OS sections', async () => {
    const { compositionSchema, sectionCatalog, sectionMeta, isSiteSection } =
      await import('../../src/editor/registry/schema')
    const { sectionVersions } = await import('../../src/editor/registry/versions')
    const valid = {
      root: { props: {} },
      content: [
        awards('a', { heading: 'Recognition', awardIds: [1] }),
        {
          type: 'Columns',
          props: {
            id: 'c',
            layout: '1-1',
            align: 'start',
            first: [awards('b', { heading: '', awardIds: [] })],
            second: [],
            third: [],
          },
        },
      ],
    }
    expect(compositionSchema.safeParse(valid).success).toBe(true)
    expect(
      compositionSchema.safeParse({
        root: {},
        content: [awards('x', { heading: '', awardIds: [], css: 'x' })],
      }).success,
    ).toBe(false)
    expect(isSiteSection('Awards')).toBe(true)
    expect((sectionMeta as Record<string, { label: string }>).Awards.label).toBe('Awards')
    expect(sectionCatalog().find((s) => (s.type as string) === 'Awards')?.props).toMatchObject({
      properties: { heading: {}, awardIds: {} },
    })
    expect((sectionVersions as Record<string, { version: number }>).Awards.version).toBe(2)
  })

  it('upcast pages saved by an older version of the section', async () => {
    const { readComposition } = await import('../../src/editor/registry/diagnose')
    const { composition, skipped } = readComposition({
      root: { props: {} },
      content: [awards('a', { title: 'Old name', awardIds: [2] })],
    })
    expect(skipped).toEqual([])
    expect(composition.content[0].props).toEqual({
      id: 'a',
      heading: 'Old name',
      awardIds: [2],
      _v: 2,
    })
  })

  it('render with their loaded data, and give the composer their fields', async () => {
    const { SectionView } = await import('../../src/components/sections')
    const { allSectionFields, createPuckConfig } = await import('../../src/editor/registry/config')
    const { emptySectionData } = await import('../../src/components/sections')
    const site = {
      Awards: [
        { id: 1, name: 'Best studio' },
        { id: 2, name: 'Not chosen' },
      ],
    }
    const html = renderToStaticMarkup(
      createElement(SectionView, {
        section: awards('a', { heading: 'Recognition', awardIds: [1] }) as never,
        ctx: { data: { ...emptySectionData, site }, headingLevel: 2 },
      }),
    )
    expect(html).toBe(
      '<section class="awards"><h2>Recognition</h2><ul><li>Best studio</li></ul></section>',
    )
    const editorData = {
      projects: [],
      services: [],
      team: [],
      clients: [],
      media: [],
      facts: [],
      contact: {},
      posts: [],
      categories: [],
      forms: [],
      blocks: [],
      site,
    }
    const fields = allSectionFields(editorData).Awards
    expect(fields.awardIds).toMatchObject({
      options: [
        { label: 'Best studio', value: 1 },
        { label: 'Not chosen', value: 2 },
      ],
    })
    const config = createPuckConfig(editorData, {} as never)
    expect((config.components as Record<string, unknown>).Awards).toMatchObject({ label: 'Awards' })
    expect(
      Object.values(config.categories!).find((c) => c.title === 'Proof')?.components,
    ).toContain('Awards')
  })

  it('load only for sections on the page, and a failing loader never stops the page', async () => {
    const { loadSiteSections } = await import('../../src/lib/site-sections')
    const find = vi.fn(async () => ({ docs: [{ id: 1, name: 'Best studio' }] }))
    const context = { find, findGlobal: async () => ({}), locale: 'en', editing: false }
    expect(await loadSiteSections(new Set(['Hero']), context)).toEqual({})
    expect(find).not.toHaveBeenCalled()
    expect(await loadSiteSections(new Set(['Awards']), context)).toEqual({
      Awards: [{ id: 1, name: 'Best studio' }],
    })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failing = { ...context, find: async () => Promise.reject(new Error('database down')) }
    expect(await loadSiteSections(null, failing)).toEqual({})
    expect(error.mock.calls[0][0]).toMatch(
      /Site section Awards: its loader failed \(database down\)/,
    )
    error.mockRestore()
  })
})

describe('site section rules', () => {
  it('refuse clashes, bad names, reserved props, bad defaults and missing upcasters', async () => {
    const { checkSiteSection, short } = await import('../../src/editor/registry/define')
    const base = {
      type: 'Awards',
      version: 1,
      label: 'A',
      category: 'Proof' as const,
      schema: { heading: short },
      defaults: { heading: '' },
    }
    const check =
      (changes: Record<string, unknown>, taken = new Set(['Hero'])) =>
      () =>
        checkSiteSection({ ...base, ...changes } as never, taken)
    expect(check({})).not.toThrow()
    expect(check({ type: 'Hero' })).toThrow(/already used/)
    expect(check({ type: 'awards' })).toThrow(/PascalCase/)
    expect(check({ schema: { id: short }, defaults: { id: '' } })).toThrow(
      /id are set by Design OS/,
    )
    expect(check({ defaults: { heading: 5 } })).toThrow(/defaults don't fit/)
    expect(check({ version: 2 })).toThrow(/needs migrate/)
  })
})
