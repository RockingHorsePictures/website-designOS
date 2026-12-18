import { describe, expect, it } from 'vitest'
import {
  diagnoseComposition,
  removeSection,
  repairSectionAt,
  repairStructure,
} from '../../src/editor/registry/diagnose'
import { emptyComposition, sectionMeta } from '../../src/editor/registry/schema'

const intro = (id: string, props: Record<string, unknown> = {}) => ({
  type: 'Intro',
  props: { ...sectionMeta.Intro.defaults, id, heading: `Heading ${id}`, ...props },
})

describe('opening a stored composition', () => {
  it('starts empty only when nothing is stored', () => {
    expect(diagnoseComposition(null)).toEqual({ state: 'empty' })
    expect(diagnoseComposition(undefined)).toEqual({ state: 'empty' })
    expect(diagnoseComposition(emptyComposition).state).toBe('valid')
  })

  it('names each failing section, keeps the rest, and repairs or removes just that one', () => {
    const stored = {
      root: { props: {} },
      content: [
        intro('a'),
        intro('b', { style: 'neon', heading: 'Kept heading' }),
        { type: 'Carousel', props: { id: 'c' } },
        intro('d'),
      ],
    }
    const found = diagnoseComposition(stored)
    expect(found.state).toBe('invalid')
    if (found.state !== 'invalid') return
    expect(found.total).toBe(4)
    expect(found.structure).toEqual([])
    expect(found.sections.map((s) => [s.index, s.label, s.repairable])).toEqual([
      [1, sectionMeta.Intro.label, true],
      [2, 'Carousel', false],
    ])
    expect(found.sections[0].heading).toBe('Kept heading')
    expect(found.sections[0].problems.join(' ')).toMatch(/^style:/)
    expect(found.sections[1].problems).toEqual(['Unknown section type “Carousel”.'])

    const fixed = removeSection(repairSectionAt(stored, 1), 2)
    const after = diagnoseComposition(fixed)
    expect(after.state).toBe('valid')
    // Only the invalid setting changed; the other sections are exactly as stored.
    expect(fixed.content[0]).toEqual(stored.content[0])
    expect(fixed.content[1]).toEqual(intro('b', { heading: 'Kept heading' }))
    expect(fixed.content[2]).toEqual(stored.content[3])
    // The stored value itself is never changed.
    expect((stored.content[1].props as { style?: string }).style).toBe('neon')
  })

  it('drops unknown settings and repairs sections inside columns', () => {
    const stored = {
      root: { props: {} },
      content: [
        intro('a', { colour: 'red' }),
        {
          type: 'Columns',
          props: {
            ...sectionMeta.Columns.defaults,
            id: 'cols',
            first: [intro('inner', { style: 'neon' })],
          },
        },
      ],
    }
    const found = diagnoseComposition(stored)
    if (found.state !== 'invalid') throw new Error('expected invalid')
    expect(found.sections.map((s) => s.repairable)).toEqual([true, true])
    expect(found.sections[0].problems[0]).toMatch(/Unknown setting: colour/)
    expect(found.sections[1].problems[0]).toMatch(/^first › #1 › style:/)
    const fixed = repairSectionAt(repairSectionAt(stored, 0), 1)
    expect(diagnoseComposition(fixed).state).toBe('valid')
  })

  it('repairs the structure without changing or removing sections', () => {
    const stored = {
      root: { props: {} },
      content: [intro('same'), intro('same')],
      extra: true,
    }
    const found = diagnoseComposition(stored)
    if (found.state !== 'invalid') throw new Error('expected invalid')
    expect(found.sections).toEqual([])
    expect(found.structure.length).toBeGreaterThan(0)
    const fixed = repairStructure(stored)
    expect(diagnoseComposition(fixed).state).toBe('valid')
    expect(fixed.content).toHaveLength(2)
    expect(fixed.content[0]).toEqual(stored.content[0])
    expect((fixed.content[1] as { props: { heading: string } }).props.heading).toBe('Heading same')
  })

  it('in a reusable block, a nested reusable block can only be removed', () => {
    const stored = {
      root: { props: {} },
      content: [intro('a'), { type: 'GlobalBlock', props: { id: 'g', blockId: 3 } }],
    }
    const found = diagnoseComposition(stored, 'blocks')
    if (found.state !== 'invalid') throw new Error('expected invalid')
    expect(found.structure).toEqual([])
    expect(found.sections).toMatchObject([{ index: 1, repairable: false }])
    expect(diagnoseComposition(removeSection(stored, 1), 'blocks').state).toBe('valid')
    expect(diagnoseComposition(stored, 'pages').state).toBe('valid')
  })
})
