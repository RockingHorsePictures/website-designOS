import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { focalPosition } from '../../src/lib/focal'
import { MediaImage, emptySectionData } from '../../src/components/sections'

describe('focal points', () => {
  it('turns Media focal points into a CSS position', () => {
    expect(focalPosition({ focalX: 20, focalY: 80 })).toBe('20% 80%')
    expect(focalPosition({ focalX: -5, focalY: 140 })).toBe('0% 100%')
    expect(focalPosition(null)).toBe('50% 50%')
    expect(focalPosition({ focalX: Number.NaN })).toBe('50% 50%')
  })
  it('crops images around the focal point', () => {
    const data = {
      ...emptySectionData,
      media: {
        7: {
          id: 7,
          url: '/api/media/file/a.jpg',
          width: 1200,
          height: 800,
          focalX: 20,
          focalY: 80,
        },
      },
    }
    const natural = renderToStaticMarkup(createElement(MediaImage, { value: 7, data }))
    expect(natural).toContain('object-position:20% 80%')
    expect(natural).toContain('height:auto')
    const cover = renderToStaticMarkup(createElement(MediaImage, { value: 7, data, cover: true }))
    expect(cover).toContain('object-fit:cover')
    expect(cover).toContain('object-position:20% 80%')
  })
})
