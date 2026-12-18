import { describe, expect, it } from 'vitest'
import {
  organizationSchema,
  personId,
  schemaFor,
  type OrganisationDetails,
} from '../../src/lib/search/metadata'
import { clockTime, countryCode, webAddress } from '../../src/cms/fields/entity'
import { urlset } from '../../src/lib/sitemap-xml'
import { pageImages } from '../../src/lib/search/page-images'

// The entity graph: who the organisation is, where, when it's open, who works there and what
// it knows, linked by @id so search engines and answer engines join the pages up.
const base = { id: 1, companyName: 'Acme Studio', language: 'en-GB' }
const node = (graph: Record<string, unknown>[], type: string) =>
  graph.find((n) => n['@type'] === type)!

describe('the organisation', () => {
  it('gives its address in parts when they are set, and as written otherwise', () => {
    expect(organizationSchema({ ...base, address: '1 High St\nBristol' } as never).address).toEqual(
      {
        '@type': 'PostalAddress',
        streetAddress: '1 High St, Bristol',
      },
    )
    const parts = organizationSchema({
      ...base,
      address: '1 High St\nBristol BS1 1AA',
      postalAddress: {
        streetAddress: '1 High St',
        locality: 'Bristol',
        region: '',
        postalCode: 'BS1 1AA',
        country: 'GB',
      },
    } as never)
    expect(parts.address).toEqual({
      '@type': 'PostalAddress',
      streetAddress: '1 High St',
      addressLocality: 'Bristol',
      postalCode: 'BS1 1AA',
      addressCountry: 'GB',
    })
  })
  it('names its logo file for Google (url) and for schema.org (contentUrl)', () => {
    const org = organizationSchema({
      ...base,
      logo: { id: 3, url: '/api/media/file/logo.png', width: 593, height: 140 },
    } as never)
    expect(org.logo).toEqual({
      '@type': 'ImageObject',
      url: expect.stringMatching(/\/api\/media\/file\/logo\.png$/),
      contentUrl: expect.stringMatching(/\/api\/media\/file\/logo\.png$/),
    })
  })
  it('describes a local business: map position, opening hours and areas served', () => {
    const settings = {
      ...base,
      organizationType: 'LocalBusiness',
      geo: { latitude: 51.4545, longitude: -2.5879 },
      openingHours: [
        {
          days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
          opens: '09:00',
          closes: '17:30',
        },
        { days: ['Saturday'], opens: '10:00', closes: '14:00' },
      ],
      areaServed: [{ name: 'Bristol' }, { name: 'South West England' }],
    }
    const org = organizationSchema(settings as never)
    expect(org['@type']).toBe('LocalBusiness')
    expect(org.geo).toEqual({ '@type': 'GeoCoordinates', latitude: 51.4545, longitude: -2.5879 })
    expect(org.openingHoursSpecification).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '09:00',
        closes: '17:30',
      },
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Saturday'],
        opens: '10:00',
        closes: '14:00',
      },
    ])
    expect(org.areaServed).toEqual(['Bristol', 'South West England'])
    // A map position and hours are a local business's; an organisation keeps only areas served.
    const plain = organizationSchema({ ...settings, organizationType: 'Organization' } as never)
    expect(plain.geo).toBeUndefined()
    expect(plain.openingHoursSpecification).toBeUndefined()
    expect(plain.areaServed).toEqual(['Bristol', 'South West England'])
  })
  it('names its founders, people, expertise and profiles on the home page', () => {
    const details: OrganisationDetails = {
      founders: [{ id: 1, name: 'Ada Lovelace', slug: 'ada-lovelace' }],
      employees: [
        { id: 1, name: 'Ada Lovelace', slug: 'ada-lovelace' },
        { id: 2, name: 'Alan Turing', slug: 'alan-turing' },
      ],
      services: ['Brand identity', 'Film'],
    }
    const org = organizationSchema(
      {
        ...base,
        socialLinks: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/company/acme' }],
        profiles: [{ url: 'https://www.wikidata.org/wiki/Q1' }],
        knowsAbout: [{ topic: 'Film' }, { topic: 'Motion design' }],
      } as never,
      details,
    )
    expect(org.founder).toEqual([
      expect.objectContaining({
        '@type': 'Person',
        '@id': personId('ada-lovelace'),
        name: 'Ada Lovelace',
      }),
    ])
    expect((org.employee as { '@id': string }[]).map((p) => p['@id'])).toEqual([
      personId('ada-lovelace'),
      personId('alan-turing'),
    ])
    expect(org.knowsAbout).toEqual(['Film', 'Motion design', 'Brand identity'])
    expect(org.sameAs).toEqual([
      'https://www.linkedin.com/company/acme',
      'https://www.wikidata.org/wiki/Q1',
    ])
    // Elsewhere the entry stays short.
    expect(organizationSchema(base as never).employee).toBeUndefined()
  })
  it('refuses field values search engines would misread', () => {
    expect(countryCode('GB')).toBe(true)
    expect(countryCode('United Kingdom')).toEqual(expect.any(String))
    expect(clockTime('09:00')).toBe(true)
    expect(clockTime('9am')).toEqual(expect.any(String))
    expect(clockTime('24:00')).toEqual(expect.any(String))
    expect(webAddress('https://www.wikidata.org/wiki/Q1')).toBe(true)
    expect(webAddress('javascript:alert(1)')).toEqual(expect.any(String))
    expect(webAddress('http://insecure.example')).toEqual(expect.any(String))
  })
})

describe('pages, services and people', () => {
  const doc = {
    id: 3,
    title: 'Brand identity',
    slug: 'brand-identity',
    summary: 'S',
    updatedAt: '',
    createdAt: '',
  }
  it('gives a service its kind and areas, falling back to the organisation’s', () => {
    const settings = { ...base, areaServed: [{ name: 'UK' }] }
    const own = schemaFor(
      { ...doc, serviceType: 'Brand identity design', areaServed: [{ name: 'Bristol' }] } as never,
      'services',
      settings as never,
    )
    expect(node(own['@graph'], 'Service')).toMatchObject({
      serviceType: 'Brand identity design',
      areaServed: ['Bristol'],
    })
    const inherited = schemaFor(doc as never, 'services', settings as never)
    expect(node(inherited['@graph'], 'Service').areaServed).toEqual(['UK'])
  })
  it('names the page’s main image', () => {
    const page = schemaFor(
      {
        ...doc,
        heroMedia: { image: { id: 9, url: '/api/media/file/hero.jpg', width: 1600, height: 900 } },
      } as never,
      'pages',
      base as never,
    )
    expect(node(page['@graph'], 'WebPage').primaryImageOfPage).toMatchObject({
      '@type': 'ImageObject',
      contentUrl: expect.stringMatching(/\/api\/media\/file\/hero\.jpg$/),
    })
  })
  it('links a post’s authors to their team pages by @id, in every language', () => {
    const post = schemaFor(
      {
        ...doc,
        authors: [{ id: 1, name: 'Ada Lovelace', role: 'Director', slug: 'ada-lovelace' }],
      } as never,
      'posts',
      base as never,
      null,
      'fr',
    )
    const author = (node(post['@graph'], 'BlogPosting').author as Record<string, unknown>[])[0]
    expect(author['@id']).toBe(personId('ada-lovelace'))
    expect(author.url).toMatch(/\/fr\/team\/ada-lovelace$/)
    expect(personId('ada-lovelace')).toMatch(/\/team\/ada-lovelace#person$/)
    expect(personId('ada-lovelace')).not.toMatch(/\/fr\//)
  })
})

describe('the image sitemap', () => {
  it('lists each page’s images, escaped', () => {
    const xml = urlset([
      { url: 'https://x.test/about', images: ['https://x.test/api/media/file/a&b.jpg'] },
      { url: 'https://x.test/contact' },
    ])
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"')
    expect(xml).toContain(
      '<image:image><image:loc>https://x.test/api/media/file/a&amp;b.jpg</image:loc></image:image>',
    )
    expect(xml.match(/<image:image>/g)).toHaveLength(1)
  })
  it('lists the images a page shows as content, not decorative ones or phone versions', () => {
    const image = (id: number, decorative = false, phoneImage?: number) => ({
      image: id,
      alt: decorative ? '' : 'An image',
      decorative,
      ...(phoneImage ? { phoneImage } : {}),
    })
    expect(
      pageImages({
        heroMedia: { image: { id: 1, url: '/a.jpg' } },
        composition: {
          root: { props: {} },
          content: [
            { type: 'Hero', props: { media: image(2, false, 3) } },
            { type: 'Media', props: { media: image(4, true) } },
            {
              type: 'Columns',
              props: { first: [{ type: 'Media', props: { media: image(5) } }], second: [] },
            },
            { type: 'Media', props: { media: image(2) } },
          ],
        },
      }),
    ).toEqual([1, 2, 5])
  })
})
