import { expect, test, type Page } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// The entity graph on Live: the organisation's address, hours, people and expertise on the home
// page; a service's kind and areas; a person linked by the same @id from every page.
const graphOf = async (page: Page, path: string) => {
  await page.goto(path)
  return (await page.locator('script[type="application/ld+json"]').allTextContents())
    .map((text) => JSON.parse(text) as { '@graph'?: Record<string, unknown>[] })
    .flatMap((schema) => schema['@graph'] ?? [])
}

test('the organisation, its services and people are described and linked by @id', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const keys = [
    'organizationType',
    'postalAddress',
    'geo',
    'openingHours',
    'areaServed',
    'knowsAbout',
    'founders',
    'profiles',
  ]
  const original = await (await page.request.get('/api/globals/site-settings?depth=0')).json()
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc as { id: number; slug: string }
  }
  const founder = await create('/api/team-members', {
    name: `Ada Founder ${stamp}`,
    role: 'Director',
    active: true,
  })
  const service = await create('/api/services', {
    title: `Brand identity ${stamp}`,
    summary: 'Identity design for organisations.',
    serviceType: 'Brand identity design',
    areaServed: [{ name: 'Bristol' }],
    _status: 'published',
  })
  try {
    const settings = await page.request.post('/api/globals/site-settings', {
      headers,
      data: {
        organizationType: 'LocalBusiness',
        postalAddress: {
          streetAddress: '1 Harbour Side',
          locality: 'Bristol',
          postalCode: 'BS1 5DB',
          country: 'GB',
        },
        geo: { latitude: 51.4495, longitude: -2.5979 },
        openingHours: [{ days: ['Monday', 'Friday'], opens: '09:00', closes: '17:30' }],
        areaServed: [{ name: 'South West England' }],
        knowsAbout: [{ topic: 'Motion design' }],
        founders: [founder.id],
        profiles: [{ url: 'https://www.wikidata.org/wiki/Q42' }],
      },
    })
    expect(settings.ok(), await settings.text()).toBe(true)
    // Search engines would misread these, so they are refused.
    const refused = await page.request.post('/api/globals/site-settings', {
      headers,
      data: { postalAddress: { country: 'United Kingdom' } },
    })
    expect(refused.ok()).toBe(false)
    await publishWorkspace(page)

    const home = await graphOf(page, '/')
    const org = home.find((n) => n['@id'] === new URL('/#organization', page.url()).href)!
    expect(org).toMatchObject({
      '@type': 'LocalBusiness',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '1 Harbour Side',
        addressLocality: 'Bristol',
        postalCode: 'BS1 5DB',
        addressCountry: 'GB',
      },
      geo: { '@type': 'GeoCoordinates', latitude: 51.4495, longitude: -2.5979 },
      openingHoursSpecification: [
        expect.objectContaining({ dayOfWeek: ['Monday', 'Friday'], opens: '09:00' }),
      ],
      areaServed: ['South West England'],
      sameAs: expect.arrayContaining(['https://www.wikidata.org/wiki/Q42']),
    })
    expect(org.knowsAbout).toEqual(
      expect.arrayContaining(['Motion design', `Brand identity ${stamp}`]),
    )
    const personID = new URL(`/team/${founder.slug}#person`, page.url()).href
    expect(org.founder).toEqual([expect.objectContaining({ '@id': personID })])
    expect((org.employee as { '@id'?: string }[]).map((p) => p['@id'])).toContain(personID)

    const servicePage = await graphOf(page, `/services/${service.slug}`)
    expect(servicePage.find((n) => n['@type'] === 'Service')).toMatchObject({
      serviceType: 'Brand identity design',
      areaServed: ['Bristol'],
    })
    // The person's own page names the same @id.
    const profile = await graphOf(page, `/team/${founder.slug}`)
    const person = profile.find((n) => n['@type'] === 'ProfilePage')!.mainEntity as Record<
      string,
      unknown
    >
    expect(person['@id']).toBe(personID)
    expect(person.url).toBe(new URL(`/team/${founder.slug}`, page.url()).href)
  } finally {
    expect(
      (
        await page.request.post('/api/globals/site-settings', {
          headers,
          data: Object.fromEntries(keys.map((k) => [k, original[k] ?? null])),
        })
      ).ok(),
    ).toBe(true)
    await page.request.delete(`/api/services/${service.id}`, { headers })
    await page.request.delete(`/api/team-members/${founder.id}`, { headers })
    await publishWorkspace(page)
  }
})
