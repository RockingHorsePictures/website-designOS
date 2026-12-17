import { describe, expect, it } from 'vitest'
import { pageTransitionOf } from '../../src/lib/site-registry'
import { compositionSchema, motionPresets } from '../../src/editor/registry/schema'

describe('motion settings', () => {
  it('page transitions are off unless a site names a class', () => {
    expect(pageTransitionOf({})).toBeNull()
    expect(pageTransitionOf({ pageTransition: 'none' })).toBeNull()
    expect(pageTransitionOf({ pageTransition: 'rise' })).toBe('rise')
    expect(pageTransitionOf({ pageTransition: 'slide-left' })).toBe('slide-left')
    for (const bad of ['Fade', 'a b', 'x;}', '-x', 'a'.repeat(41)])
      expect(() => pageTransitionOf({ pageTransition: bad })).toThrow(/class name/)
  })
  it('sections accept the stagger and scroll-linked presets', () => {
    expect(motionPresets).toEqual(expect.arrayContaining(['stagger', 'scroll']))
    const page = (motion: string) =>
      compositionSchema.safeParse({
        root: { props: {} },
        content: [
          { type: 'Text', props: { id: 't', heading: 'H', body: 'B', width: 'narrow', motion } },
        ],
      })
    expect(page('stagger').success).toBe(true)
    expect(page('scroll').success).toBe(true)
    expect(page('spin').success).toBe(false)
  })
})
