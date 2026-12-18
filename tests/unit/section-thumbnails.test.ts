import { describe, expect, it } from 'vitest'
import { outlines } from '../../src/editor/SectionThumbnail'
import { sectionMeta } from '../../src/editor/registry/schema'
import { siteSectionSchemas } from '../../src/site/sections/schemas'

describe('add panel', () => {
  it('describes and outlines every Design OS section', () => {
    const site = new Set(siteSectionSchemas.map((s) => s.type))
    for (const [type, meta] of Object.entries(sectionMeta)) {
      if (site.has(type)) continue
      expect(meta.description.trim(), type).not.toBe('')
      expect(outlines[type], type).toMatch(/^[htibcsqfm]+(\/[htibcsqfm]+)*$/)
    }
  })
})
