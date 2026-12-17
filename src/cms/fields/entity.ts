import type { Field } from 'payload'

// Fields that describe the organisation and its services to search engines and answer engines
// (schema.org: PostalAddress, LocalBusiness, Service; src/lib/search/metadata.ts). All optional.

export const countryCode = (value: unknown) =>
  !value ||
  (typeof value === 'string' && /^[A-Z]{2}$/.test(value)) ||
  'Use the two-letter country code, such as GB, US or FR.'
export const clockTime = (value: unknown) =>
  !value ||
  (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) ||
  'Use 24-hour time, such as 09:00 or 17:30.'
export const webAddress = (value: unknown) =>
  !value ||
  (typeof value === 'string' && /^https:\/\/[^\s/]+\.[^\s]+$/.test(value)) ||
  'Use a full https:// address.'

export const weekDays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const
// Organisation types that are businesses with a place customers can visit or call.
export const localBusinessTypes = ['LocalBusiness', 'ProfessionalService']

// Places a service or the organisation serves: "Bristol", "South West England", "UK".
export const areaServedField = (description: string): Field => ({
  name: 'areaServed',
  label: 'Areas served',
  labels: { singular: 'Area served', plural: 'Areas served' },
  type: 'array',
  maxRows: 30,
  admin: { description },
  fields: [{ name: 'name', label: 'Place', type: 'text', required: true, localized: true }],
})

export const postalAddressField: Field = {
  name: 'postalAddress',
  label: 'Address for search engines',
  type: 'group',
  admin: {
    description:
      'The address in parts, so search engines and maps read it correctly. Visitors see the address above.',
  },
  fields: [
    { name: 'streetAddress', label: 'Street', type: 'text' },
    {
      type: 'row',
      fields: [
        { name: 'locality', label: 'Town or city', type: 'text', admin: { width: '50%' } },
        { name: 'region', label: 'County, state or region', type: 'text', admin: { width: '50%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'postalCode', label: 'Postcode', type: 'text', admin: { width: '50%' } },
        {
          name: 'country',
          label: 'Country code',
          type: 'text',
          validate: countryCode,
          admin: { width: '50%', description: 'Two letters, such as GB, US or FR.' },
        },
      ],
    },
  ],
}

// Shown for local businesses only (Organisation type above).
export const localBusinessField: Field = {
  type: 'collapsible',
  label: 'Local business details',
  admin: {
    initCollapsed: true,
    condition: (data) => localBusinessTypes.includes(data?.organizationType),
    description: 'For maps and local search: where the business is and when it is open.',
  },
  fields: [
    {
      name: 'geo',
      label: 'Map position',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'latitude',
              type: 'number',
              min: -90,
              max: 90,
              admin: { width: '50%', step: 0.000001 },
            },
            {
              name: 'longitude',
              type: 'number',
              min: -180,
              max: 180,
              admin: { width: '50%', step: 0.000001 },
            },
          ],
        },
      ],
    },
    {
      name: 'openingHours',
      label: 'Opening hours',
      labels: { singular: 'Opening hours', plural: 'Opening hours' },
      type: 'array',
      maxRows: 14,
      admin: { description: 'One row per set of days with the same hours.' },
      fields: [
        {
          name: 'days',
          type: 'select',
          hasMany: true,
          required: true,
          options: weekDays.map((day) => ({ label: day, value: day })),
        },
        {
          type: 'row',
          fields: [
            {
              name: 'opens',
              type: 'text',
              required: true,
              validate: clockTime,
              admin: { width: '50%', placeholder: '09:00' },
            },
            {
              name: 'closes',
              type: 'text',
              required: true,
              validate: clockTime,
              admin: { width: '50%', placeholder: '17:30' },
            },
          ],
        },
      ],
    },
  ],
}

// Who the organisation is, for its entry in search engines' and answer engines' knowledge.
export const organisationIdentityField: Field = {
  type: 'collapsible',
  label: 'About the organisation (for search engines)',
  admin: {
    initCollapsed: true,
    description:
      'Optional. Search engines and AI answer engines use these to recognise the organisation.',
  },
  fields: [
    {
      name: 'founders',
      type: 'relationship',
      relationTo: 'team-members',
      hasMany: true,
      admin: { description: 'People who founded the organisation, from Team.' },
    },
    {
      name: 'knowsAbout',
      label: 'Areas of expertise',
      labels: { singular: 'Area of expertise', plural: 'Areas of expertise' },
      type: 'array',
      maxRows: 30,
      admin: {
        description:
          'Subjects the organisation is expert in. Published services are added for you.',
      },
      fields: [{ name: 'topic', type: 'text', required: true, localized: true }],
    },
    areaServedField('Places the organisation serves, such as a city, region or country.'),
    {
      name: 'profiles',
      label: 'Other profiles',
      labels: { singular: 'Profile', plural: 'Profiles' },
      type: 'array',
      maxRows: 20,
      admin: {
        description:
          'Pages elsewhere about the organisation, such as Wikidata, a company register or a professional directory. Social links are included already.',
      },
      fields: [{ name: 'url', type: 'text', required: true, validate: webAddress }],
    },
  ],
}
