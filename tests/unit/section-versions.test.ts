import { describe, expect, it } from 'vitest'
import { readComposition } from '@/editor/registry/diagnose'
import {
  prepareForSave,
  sectionVersions,
  upcastComposition,
  type SectionVersions,
} from '@/editor/registry/versions'
import { readReleaseSnapshot } from '@/lib/release-format'

// A pretend change to the Text section: version 1 stored `wide: boolean`, version 2 `width`.
const versions: SectionVersions = {
  ...sectionVersions,
  Text: {
    version: 2,
    migrate: (props, from) => {
      if (from !== 1) throw new Error(`no step from ${from}`)
      const { wide, ...rest } = props
      return { ...rest, width: wide ? 'wide' : 'narrow' }
    },
  },
}
const oldText = (id: string) => ({
  type: 'Text',
  props: { id, heading: 'H', body: 'B', wide: true },
})
const newText = (id: string) => ({
  type: 'Text',
  props: { id, heading: 'H', body: 'B', width: 'narrow' },
})
const columns = (id: string, first: unknown[]) => ({
  type: 'Columns',
  props: { id, layout: '1-1', align: 'start', first, second: [], third: [] },
})

describe('section versions', () => {
  it('every section has a version, and unversioned data is read as stored', () => {
    expect(Object.values(sectionVersions).every((v) => v.version >= 1)).toBe(true)
    const stored = { root: { props: {} }, content: [newText('a')] }
    expect(upcastComposition(stored).content[0]).toBe(stored.content[0])
    expect(prepareForSave(stored).content[0]).toBe(stored.content[0])
  })

  it('reading upcasts older sections, including inside Columns', () => {
    const read = upcastComposition(
      { root: { props: {} }, content: [oldText('a'), columns('c', [oldText('b')])] },
      versions,
    ) as { content: { props: Record<string, unknown> }[] }
    expect(read.content[0].props).toEqual({
      id: 'a',
      heading: 'H',
      body: 'B',
      width: 'wide',
      _v: 2,
    })
    expect((read.content[1].props.first as { props: unknown }[])[0].props).toMatchObject({
      id: 'b',
      width: 'wide',
      _v: 2,
    })
  })

  it('an unversioned section that already fits the current rules is current', () => {
    const read = upcastComposition({ root: { props: {} }, content: [newText('a')] }, versions)
    expect(read.content[0].props).toEqual(newText('a').props)
  })

  it('saving stamps new sections and upcasts stored ones', () => {
    const saved = prepareForSave(
      {
        root: { props: {} },
        content: [
          newText('new'),
          oldText('old'),
          { ...oldText('one'), props: { ...oldText('one').props, _v: 1 } },
        ],
      },
      versions,
    ) as { content: { props: Record<string, unknown> }[] }
    expect(saved.content[0].props).toEqual({
      id: 'new',
      heading: 'H',
      body: 'B',
      width: 'narrow',
      _v: 2,
    })
    expect(saved.content[1].props).toMatchObject({ id: 'old', width: 'wide', _v: 2 })
    expect(saved.content[1].props).not.toHaveProperty('wide')
    expect(saved.content[2].props).toMatchObject({ id: 'one', width: 'wide', _v: 2 })
  })

  it('a failing upcaster leaves the section as saved', () => {
    const stored = {
      root: { props: {} },
      content: [{ ...oldText('a'), props: { ...oldText('a').props, _v: 0.5 } }],
    }
    const broken: SectionVersions = {
      ...versions,
      Text: {
        version: 3,
        migrate: () => {
          throw new Error('x')
        },
      },
    }
    const read = upcastComposition(stored, broken) as typeof stored
    expect(read.content[0]).toBe(stored.content[0])
  })
})

describe('reading a page never blanks it', () => {
  it('keeps every valid section and reports the rest', () => {
    const { composition, skipped } = readComposition({
      root: { props: { pageHeader: 'sideways' } },
      content: [
        newText('a'),
        { type: 'Text', props: { id: 'b', heading: 42 } },
        { type: 'Marquee', props: { id: 'c' } },
        newText('a'),
        columns('d', [newText('e'), { type: 'Hero', props: { id: 'f' } }]),
        newText('g'),
      ],
    })
    expect(composition.root.props).toEqual({})
    expect(composition.content.map((s) => s.props.id)).toEqual(['a', 'd', 'g'])
    expect(
      (composition.content[1].props as { first: { props: { id: string } }[] }).first.map(
        (s) => s.props.id,
      ),
    ).toEqual(['e'])
    expect(skipped.map((s) => [s.index, s.type])).toEqual([
      [1, 'Text'],
      [2, 'Marquee'],
      [3, 'Text'],
      [4, 'Hero (in Columns)'],
    ])
    expect(skipped[2].problems).toEqual(['Another section has the same ID.'])
    expect(skipped[1].problems[0]).toMatch(/Unknown section type “Marquee”/)
  })

  it('valid compositions are returned whole, and blocks cannot hold blocks', () => {
    const valid = { root: { props: {} }, content: [newText('a')] }
    expect(readComposition(valid)).toEqual({ composition: valid, skipped: [] })
    const { composition, skipped } = readComposition(
      {
        root: { props: {} },
        content: [newText('a'), { type: 'GlobalBlock', props: { id: 'b', blockId: 3 } }],
      },
      'blocks',
    )
    expect(composition.content).toHaveLength(1)
    expect(skipped[0].problems).toEqual(['A reusable block cannot contain another reusable block.'])
  })
})

describe('reading releases never takes the site down', () => {
  const body = { collections: { pages: [] }, globals: {} }
  it('reads the current format, and a newer one with the same shape', () => {
    const log: string[] = []
    expect(
      readReleaseSnapshot({ id: 1, formatVersion: 1, snapshot: body }, { log: (m) => log.push(m) }),
    ).toBe(body)
    expect(log).toEqual([])
    expect(
      readReleaseSnapshot({ id: 2, formatVersion: 2, snapshot: body }, { log: (m) => log.push(m) }),
    ).toBe(body)
    expect(log[0]).toMatch(/Release #2 is in format 2; this code reads format 1/)
  })
  it('upcasts older formats step by step', () => {
    const upcasters = {
      1: (s: Record<string, unknown>) => ({ ...s, globals: s.settings, step1: true }),
      2: (s: Record<string, unknown>) => ({ ...s, step2: true }),
    }
    const read = readReleaseSnapshot(
      { id: 3, formatVersion: 1, snapshot: { collections: {}, settings: {} } },
      { format: 3, upcasters, log: () => {} },
    ) as unknown as Record<string, unknown>
    expect(read).toMatchObject({ step1: true, step2: true, globals: {} })
  })
  it('returns nothing (and logs) for what it cannot read', () => {
    const log: string[] = []
    expect(
      readReleaseSnapshot(
        { id: 4, formatVersion: 9, snapshot: 'garbage' },
        { log: (m) => log.push(m) },
      ),
    ).toBeNull()
    expect(log[0]).toMatch(/can't be read by this code/)
    expect(
      readReleaseSnapshot(
        { id: 5, formatVersion: 1, snapshot: body },
        {
          format: 2,
          upcasters: {
            1: () => {
              throw new Error('bad')
            },
          },
          log: (m) => log.push(m),
        },
      ),
    ).toBeNull()
    expect(log[1]).toMatch(/upcasting format 1 failed/)
  })
})
