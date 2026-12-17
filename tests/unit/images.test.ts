import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { blurPlaceholder } from '../../src/cms/hooks/placeholder'
import { blurProps } from '../../src/components/sections'
import { metadataFor } from '../../src/lib/search/metadata'
import type { Page, SiteSetting } from '../../src/payload-types'

describe('image placeholders', () => {
  it('makes a tiny blurred copy of the image as a data address', async () => {
    const image = await sharp({
      create: { width: 1600, height: 900, channels: 3, background: '#2050c0' },
    })
      .jpeg()
      .toBuffer()
    const placeholder = await blurPlaceholder(image)
    expect(placeholder).toMatch(/^data:image\/webp;base64,/)
    expect(placeholder!.length).toBeLessThan(600)
    const decoded = await sharp(Buffer.from(placeholder!.split(',')[1], 'base64')).metadata()
    expect(Math.max(decoded.width!, decoded.height!)).toBeLessThanOrEqual(16)
  })

  it('gives no placeholder for a file that is not an image', async () => {
    expect(await blurPlaceholder(Buffer.from('not an image'))).toBeNull()
  })

  it('blurs up only from a stored image placeholder', () => {
    expect(blurProps({ placeholder: 'data:image/webp;base64,AAAA' })).toEqual({
      placeholder: 'blur',
      blurDataURL: 'data:image/webp;base64,AAAA',
    })
    expect(blurProps({ placeholder: null })).toEqual({})
    expect(blurProps({ placeholder: 'javascript:alert(1)' })).toEqual({})
  })
})

describe('sharing images', () => {
  const settings = { companyName: 'Acme' } as SiteSetting
  const page = (image: unknown) =>
    ({
      title: 'About',
      slug: 'about',
      summary: 'About us.',
      heroMedia: { image },
    }) as unknown as Page

  it('share the 1200×630 crop when the image has one', () => {
    const meta = metadataFor(
      page({
        url: '/api/media/file/a.jpg',
        sizes: { social: { url: '/api/media/file/a-1200x630.jpg' } },
      }),
      'pages',
      settings,
    )
    expect(String((meta.openGraph?.images as string[])[0])).toMatch(/a-1200x630\.jpg$/)
    expect(String((meta.twitter?.images as string[])[0])).toMatch(/a-1200x630\.jpg$/)
  })

  it('share the original when there is no crop (older or smaller images)', () => {
    const meta = metadataFor(
      page({ url: '/api/media/file/b.jpg', sizes: { social: { url: null } } }),
      'pages',
      settings,
    )
    expect(String((meta.openGraph?.images as string[])[0])).toMatch(/\/b\.jpg$/)
  })
})
