import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'
import { MediaImage, emptySectionData } from '../../src/components/sections'
import { readPath } from '../../src/editor/FocalField'
import { compositionMedia, sectionSchemas } from '../../src/editor/registry/schema'
import { Remapper } from '../../src/lib/content-transfer/remap'
import { auditContent } from '../../src/lib/quality'
import { fieldRefs } from '../../src/lib/references'
import { collectAssets } from '../../src/lib/release-assets'

// Each use of an image can choose its own focal point and a different image for phones.
const use = {
  image: 7,
  alt: 'A harbour',
  decorative: false,
  focal: { x: 10, y: 90 },
  phoneImage: 8,
}
const composition = {
  root: { props: {} },
  content: [{ type: 'Media', props: { id: 'm', media: use, caption: '', size: 'content' } }],
}
const data = {
  ...emptySectionData,
  media: {
    7: { id: 7, url: '/api/media/file/wide.jpg', width: 1600, height: 900, focalX: 50, focalY: 50 },
    8: { id: 8, url: '/api/media/file/tall.jpg', width: 800, height: 1200, focalX: 30, focalY: 20 },
  },
}

describe('per-use focal points and phone images', () => {
  it('are valid section props, and older ones without them still are', () => {
    const props = { id: 'm', media: use, caption: '', size: 'content' }
    expect(sectionSchemas.Media.shape.props.safeParse(props).success).toBe(true)
    const older = { ...props, media: { image: 7, alt: '', decorative: false } }
    expect(sectionSchemas.Media.shape.props.safeParse(older).success).toBe(true)
    const bad = { ...props, media: { ...use, focal: { x: 120, y: 0 } } }
    expect(sectionSchemas.Media.shape.props.safeParse(bad).success).toBe(false)
  })
  it('render the phone image for small screens and each focal point', () => {
    const html = renderToStaticMarkup(createElement(MediaImage, { value: use, data, cover: true }))
    expect(html).toContain('<picture class="dos-art"')
    expect(html).toContain('--dos-focal-main:10% 90%')
    expect(html).toContain('--dos-focal-phone:30% 20%')
    expect(html).toMatch(/<source media="\(max-width: 767px\)" srcSet="[^"]*tall\.jpg/)
    expect(html).toContain('alt="A harbour"')
    const plain = renderToStaticMarkup(
      createElement(MediaImage, { value: { ...use, phoneImage: null }, data }),
    )
    // In the workspace, images load directly (unoptimized): the phone source still has an address.
    const workspace = renderToStaticMarkup(
      createElement(MediaImage, { value: use, data: { ...data, privateMedia: true } }),
    )
    expect(workspace).toMatch(
      /<source media="\(max-width: 767px\)" srcSet="\/api\/media\/file\/tall\.jpg"/,
    )
    expect(plain).not.toContain('<picture')
    expect(plain).toContain('object-position:10% 90%')
  })
  it('count the phone image as used everywhere images are tracked', () => {
    expect(compositionMedia(composition as never).sort()).toEqual([7, 8])
    const field = { name: 'composition', type: 'json' } as Field
    expect([...fieldRefs(field, composition, ['media'])].sort()).toEqual(['media:7', 'media:8'])
    const found = { media: new Set<number>(), fonts: new Set<number>() }
    collectAssets({ composition }, [field], found)
    expect([...found.media].sort()).toEqual([7, 8])
    const remap = new Remapper({ media: { '7': 70, '8': 80 } }, ['media'])
    const moved = remap.json(composition, 'page') as typeof composition
    expect(moved.content[0].props.media).toMatchObject({ image: 70, phoneImage: 80 })
  })
  it('need a description for the phone image too', () => {
    const findings = auditContent(
      {
        title: 'T',
        slug: 't',
        composition: {
          ...composition,
          content: [
            {
              ...composition.content[0],
              props: { ...composition.content[0].props, media: { ...use, alt: '' } },
            },
          ],
        },
      },
      { media: { 7: { alt: 'Wide' }, 8: { alt: '' } } },
    )
    expect(findings.some((f) => /needs a description/.test(f.message))).toBe(true)
  })
  it('find the image beside a focal field', () => {
    expect(readPath({ items: [{}, { media: { image: 3 } }] }, 'items[1].media.image')).toBe(3)
    expect(readPath(undefined, 'media.image')).toBeUndefined()
  })
})
