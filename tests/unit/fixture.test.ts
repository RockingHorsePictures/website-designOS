import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { contractFixture, sectionsWithoutSamples } from '../../src/editor/registry/fixture'
import { allSections, motionPresets, sectionTypes } from '../../src/editor/registry/schema'
import { checkSiteSection } from '../../src/editor/registry/define'

// The contract fixture page (src/editor/registry/fixture.ts) must show every registered section.
describe('contract fixture page', () => {
  const fixture = contractFixture({ image: 1, form: 2, block: 3 })
  it('has every registered section, and fits the page rules', () => {
    const types = new Set(allSections(fixture.content).map((s) => s.type))
    const missing = sectionTypes.filter((type) => !types.has(type))
    expect(missing, 'add these sections to src/editor/registry/fixture.ts').toEqual([])
    expect(
      sectionsWithoutSamples(),
      'give these site sections an `example` (src/site/sections/schemas.ts)',
    ).toEqual([])
  })
  it('shows each entrance motion, for the reduced-motion check', () => {
    const shown = new Set(fixture.content.map((s) => s.props.motion))
    expect(motionPresets.filter((m) => m !== 'none' && !shown.has(m))).toEqual([])
  })
  it('names every top-level section, uniquely, and every nested one', () => {
    const anchors = fixture.content.map((s) => s.props.anchor)
    expect(anchors.every((a) => /^fixture-\d+$/.test(String(a)))).toBe(true)
    expect(new Set(anchors).size).toBe(anchors.length)
    const ids = allSections(fixture.content).map((s) => s.props.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it("checks a site section's variants against its schema", () => {
    const definition = {
      type: 'Award',
      version: 1,
      label: 'Award',
      category: 'Text' as const,
      schema: { heading: z.string() },
      defaults: { heading: '' },
      example: { heading: 'An award' },
      variants: [{ heading: 'Fine' }, { heading: 3 }],
    }
    expect(() => checkSiteSection(definition as never, new Set())).toThrow(
      /its variant 2 doesn't fit its schema/,
    )
  })
})
