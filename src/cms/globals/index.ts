import type { GlobalConfig, Field } from 'payload'
import { adminField, authenticated, destinationField, signOffField } from '../access'
import { defaultRetention, retentionOptions } from '../../lib/enquiry-retention'
import { linkFields, linkURL, linkURLHelp, newTab } from '../fields/shared'
import { localBusinessField, organisationIdentityField, postalAddressField } from '../fields/entity'
import { safeLink } from '../../lib/urls'
import { defaultLocale, localeLabel, supportedLocales } from '../../lib/locales'
import { englishText, overrideProblem, type TextKey } from '../../lib/interface-text'
import {
  colorModes,
  darkTokenDefaults,
  tokenDefaults,
  validColor,
  type TokenName,
} from '../../design-system/tokens'
import { tokenInfo } from '../../design-system/contrast'
import { listingOrderOptions, orderedCollections } from '../../lib/ordering'
import { fontOptions, weightOptions, typographyDefaults } from '../../design-system/typography'
import {
  allowedHosts,
  hostProblem,
  scriptProblem,
  type ScriptSettings,
} from '../../lib/site-scripts'

const publicAccess = { read: () => true, update: authenticated }
// A link in a menu: a one-line description is optional, for menus whose design shows one.
const menuDescription: Field = {
  name: 'description',
  type: 'text',
  localized: true,
  admin: { description: 'Optional one line, shown by menus whose design has room for it.' },
}
const menuLinkFields: Field[] = [...linkFields, menuDescription]
const opensMenu = (menu?: string) => menu === 'dropdown' || menu === 'mega'
export const Navigation: GlobalConfig = {
  slug: 'navigation',
  admin: { group: 'Website' },
  access: publicAccess,
  versions: { max: 20 },
  fields: [
    {
      name: 'primary',
      label: 'Main menu',
      type: 'array',
      labels: { singular: 'Link', plural: 'Links' },
      admin: {
        description:
          'A link can open a dropdown of links, or a mega menu of titled columns. The site design decides how they look.',
      },
      fields: [
        { name: 'label', type: 'text', required: true, localized: true },
        {
          name: 'menu',
          label: 'Opens',
          type: 'select',
          defaultValue: 'none',
          options: [
            { label: 'Nothing: it is a link', value: 'none' },
            { label: 'A dropdown of links', value: 'dropdown' },
            { label: 'A mega menu of titled columns', value: 'mega' },
          ],
        },
        {
          ...linkURL(false),
          admin: {
            ...(linkURL().admin as object),
            description:
              'Required for a plain link. For a menu it is optional: leave it empty and the label only opens the menu.',
          },
          validate: (value: unknown, { siblingData }: { siblingData: { menu?: string } }) => {
            if (value === '' || value == null)
              return opensMenu(siblingData.menu) || 'Choose where this link goes.'
            return (typeof value === 'string' && safeLink(value)) || linkURLHelp
          },
        } as Field,
        newTab,
        menuDescription,
        {
          name: 'links',
          type: 'array',
          labels: { singular: 'Link', plural: 'Links' },
          admin: { condition: (_, sibling) => sibling?.menu === 'dropdown' },
          fields: menuLinkFields,
        },
        {
          name: 'columns',
          type: 'array',
          labels: { singular: 'Column', plural: 'Columns' },
          admin: { condition: (_, sibling) => sibling?.menu === 'mega' },
          fields: [
            { name: 'title', type: 'text', required: true, localized: true },
            {
              ...linkURL(false),
              admin: {
                ...(linkURL().admin as object),
                description: 'Optional: makes the column title a link.',
              },
            } as Field,
            {
              name: 'links',
              type: 'array',
              labels: { singular: 'Link', plural: 'Links' },
              fields: menuLinkFields,
            },
          ],
        },
      ],
    },
    {
      name: 'secondary',
      label: 'Secondary links',
      type: 'array',
      labels: { singular: 'Link', plural: 'Links' },
      fields: linkFields,
    },
    {
      name: 'footer',
      label: 'Footer links',
      type: 'array',
      labels: { singular: 'Link', plural: 'Links' },
      fields: linkFields,
    },
  ],
}
export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Site Settings',
  admin: { group: 'Website' },
  access: publicAccess,
  versions: { max: 20 },
  fields: [
    { name: 'companyName', type: 'text', required: true },
    {
      type: 'collapsible',
      label: 'Brand assets',
      admin: { initCollapsed: false },
      fields: [
        {
          name: 'logo',
          label: 'Main logo',
          type: 'upload',
          relationTo: 'media',
          admin: {
            description:
              'Used in the website header. A transparent PNG or WebP works well. Leave empty to display the company name.',
          },
        },
        {
          name: 'inverseLogo',
          label: 'Logo for dark backgrounds',
          type: 'upload',
          relationTo: 'media',
          admin: {
            description:
              'Optional light version, available to the website designer for dark sections.',
          },
        },
        {
          name: 'siteIcon',
          label: 'Browser icon',
          type: 'upload',
          relationTo: 'media',
          admin: {
            description:
              'A square PNG, ideally 512 × 512 pixels. This appears in browser tabs and bookmarks.',
          },
        },
      ],
    },
    { name: 'description', type: 'textarea', localized: true },
    { name: 'email', type: 'email' },
    { name: 'phone', type: 'text' },
    {
      name: 'address',
      type: 'textarea',
      admin: { description: 'Postal address shown in Contact sections. One line per row.' },
    },
    postalAddressField,
    {
      type: 'row',
      fields: [
        {
          name: 'language',
          type: 'text',
          defaultValue: 'en',
          validate: (v: unknown) =>
            !v ||
            (typeof v === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v)) ||
            'Use a language tag such as en, en-GB or fr.',
          admin: { width: '50%', description: 'Website language, for example en-GB.' },
        },
        {
          name: 'organizationType',
          label: 'Organisation type (for search engines)',
          type: 'select',
          defaultValue: 'Organization',
          options: [
            'Organization',
            'Corporation',
            'LocalBusiness',
            'ProfessionalService',
            'NGO',
            'EducationalOrganization',
            'MedicalOrganization',
            'SportsOrganization',
            'PerformingGroup',
          ],
          admin: { width: '50%' },
        },
      ],
    },
    localBusinessField,
    organisationIdentityField,
    { name: 'footerText', type: 'textarea', localized: true },
    { name: 'socialLinks', type: 'array', fields: linkFields },
    { name: 'legalLinks', type: 'array', fields: linkFields },
    { name: 'defaultShareImage', type: 'upload', relationTo: 'media' },
    {
      name: 'languages',
      label: 'Additional languages',
      type: 'select',
      hasMany: true,
      options: supportedLocales
        .filter((l) => l.code !== defaultLocale)
        .map((l) => ({ label: l.label, value: l.code })),
      admin: {
        description: `The main language is ${localeLabel(defaultLocale)}. Add languages to translate pages; untranslated fields show the main language. Translated pages live at /<code>/… (for example /fr/about).`,
      },
    },
    {
      type: 'collapsible',
      label: 'Listing order',
      admin: {
        initCollapsed: true,
        description:
          'How each kind of record is ordered wherever it is listed on the site. Arrange the custom order by dragging rows in each list (or typing a Position on a record). A list section can choose a different order.',
      },
      fields: [
        {
          name: 'listingOrder',
          type: 'group',
          label: false,
          fields: [
            ['services', 'Services'],
            ['caseStudies', 'Case studies'],
            ['team', 'Team'],
            ['posts', 'Blog posts'],
            ['categories', 'Blog categories'],
            ['clients', 'Clients (logos)'],
          ].map(([name, label]) => ({
            name,
            label,
            type: 'select' as const,
            options: listingOrderOptions,
            defaultValue: Object.values(orderedCollections).find((c) => c.setting === name)!
              .fallback,
          })),
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Announcement bar',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'announcement',
          type: 'group',
          label: false,
          fields: [
            { name: 'enabled', type: 'checkbox', defaultValue: false },
            { name: 'text', type: 'text', localized: true },
            { name: 'linkLabel', type: 'text', localized: true },
            {
              name: 'linkURL',
              type: 'text',
              validate: (v: unknown) =>
                !v || (typeof v === 'string' && safeLink(v)) || 'Use a safe link.',
            },
            { name: 'dismissible', type: 'checkbox', defaultValue: true },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Analytics & cookies',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'analytics',
          type: 'group',
          label: false,
          // Decides who receives visitor data / site ownership proofs: people only, never AI.
          access: { create: destinationField, update: destinationField },
          fields: [
            {
              name: 'provider',
              type: 'select',
              defaultValue: 'none',
              options: [
                { label: 'None', value: 'none' },
                { label: 'Vercel Web Analytics (cookie-free)', value: 'vercel' },
                { label: 'Plausible (cookie-free)', value: 'plausible' },
                { label: 'Fathom (cookie-free)', value: 'fathom' },
                { label: 'Umami (cookie-free)', value: 'umami' },
                { label: 'Google Analytics 4 (uses cookies; asks consent)', value: 'ga4' },
              ],
            },
            {
              name: 'siteId',
              label: 'Site ID / domain / measurement ID',
              type: 'text',
              admin: {
                condition: (_, sibling) => !['none', 'vercel'].includes(sibling?.provider),
                description:
                  'Plausible: your domain · Fathom: site ID · Umami: website ID · GA4: G-XXXXXXX',
              },
              validate: (v: unknown) =>
                !v ||
                (typeof v === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(v)) ||
                'Check the ID.',
            },
            {
              name: 'scriptURL',
              label: 'Umami script URL',
              type: 'text',
              admin: { condition: (_, sibling) => sibling?.provider === 'umami' },
              validate: (v: unknown) =>
                !v || (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v)) || 'Use https.',
            },
            {
              // src/lib/measure.ts: Core Web Vitals and visits from AI assistants, on Overview.
              name: 'measure',
              label: 'Measure page speed and visits from AI assistants',
              type: 'checkbox',
              defaultValue: true,
              admin: {
                description:
                  'Counts, per page and day, how fast pages load for real visitors and how many visits come from ChatGPT, Perplexity, Claude, Copilot and Gemini. No cookies and nothing that identifies a visitor, so no consent is needed. Shown on Overview.',
              },
            },
          ],
        },
        {
          name: 'consent',
          type: 'group',
          label: 'Cookie notice',
          fields: [
            {
              name: 'message',
              type: 'textarea',
              localized: true,
              defaultValue:
                'We use cookies to understand how our website is used. You can accept or decline analytics cookies.',
            },
            {
              name: 'policyURL',
              type: 'text',
              label: 'Privacy policy link',
              access: { create: destinationField, update: destinationField },
              validate: (v: unknown) =>
                !v || (typeof v === 'string' && safeLink(v)) || 'Use a page path or https link.',
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Scripts',
      admin: {
        initCollapsed: true,
        description:
          'Third-party scripts such as analytics, chat or booking widgets. Administrators only. Each loads from a host on the list below, and only after visitors allow its kind of cookies, unless it is necessary for the site to work.',
      },
      fields: [
        {
          name: 'scriptHosts',
          type: 'array',
          label: 'Allowed hosts',
          labels: { singular: 'Host', plural: 'Hosts' },
          // Which outside code runs on every visitor's browser: administrators only, never AI.
          access: { create: adminField, update: adminField },
          admin: {
            description:
              'Scripts may load only from these addresses, and the scripts they load must come from here too.',
          },
          fields: [
            {
              name: 'origin',
              type: 'text',
              required: true,
              label: 'Host',
              admin: { placeholder: 'https://widget.example.com' },
              validate: (value: unknown) => hostProblem(value) ?? true,
            },
          ],
        },
        {
          name: 'scripts',
          type: 'array',
          labels: { singular: 'Script', plural: 'Scripts' },
          access: { create: adminField, update: adminField },
          fields: [
            { name: 'label', type: 'text', required: true, label: 'Name' },
            {
              name: 'src',
              type: 'text',
              required: true,
              label: 'Script address',
              admin: { placeholder: 'https://widget.example.com/embed.js' },
              validate: (value: unknown, { data }: { data?: Partial<ScriptSettings> }) =>
                scriptProblem(value, allowedHosts(data)) ?? true,
            },
            {
              name: 'category',
              type: 'select',
              required: true,
              defaultValue: 'marketing',
              label: 'Kind',
              options: [
                { label: 'Analytics (asks visitors first)', value: 'analytics' },
                { label: 'Marketing (asks visitors first)', value: 'marketing' },
                { label: 'Necessary (always runs; no cookies for tracking)', value: 'necessary' },
              ],
            },
            {
              name: 'strategy',
              type: 'select',
              defaultValue: 'afterInteractive',
              label: 'Load',
              options: [
                { label: 'Once the page is ready', value: 'afterInteractive' },
                { label: 'When the browser is idle', value: 'lazyOnload' },
              ],
            },
            {
              name: 'pages',
              type: 'relationship',
              relationTo: 'pages',
              hasMany: true,
              label: 'Only on these pages',
              admin: { description: 'Leave empty to load it on every page.' },
            },
            { name: 'enabled', type: 'checkbox', defaultValue: true, label: 'On' },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Enquiries',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'enquiryRetention',
          type: 'select',
          label: 'Keep enquiries for',
          defaultValue: defaultRetention,
          options: retentionOptions,
          // How long visitors' personal data is kept: administrators decide, never AI.
          access: { create: adminField, update: adminField },
          admin: {
            description:
              'Older enquiries are removed automatically. Keep them only as long as you need them; say so in your privacy policy.',
          },
        },
        {
          // Sites that existed before retention: nothing is removed until 30 days after the
          // update (the owner's decision of 2026-12-15). Set by the migration only.
          name: 'enquiryRetentionFrom',
          type: 'date',
          label: 'Automatic removal starts',
          access: { create: () => false, update: () => false },
          admin: {
            readOnly: true,
            condition: (data) => Boolean(data?.enquiryRetentionFrom),
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Locks',
      admin: { initCollapsed: true },
      fields: [
        {
          // Checked by the approvals API (src/app/api/protection/route.ts).
          name: 'unlocking',
          type: 'select',
          label: 'Who can unlock',
          defaultValue: 'editors',
          options: [
            { label: 'Editors and administrators', value: 'editors' },
            { label: 'Administrators only', value: 'admins' },
          ],
          access: { create: adminField, update: adminField },
          admin: {
            description:
              'Anyone who can publish can approve and lock. Choose who can remove a lock. Only administrators can change this.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Search engine verification',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'verification',
          type: 'group',
          label: false,
          // Decides who receives visitor data / site ownership proofs: people only, never AI.
          access: { create: destinationField, update: destinationField },
          fields: [
            { name: 'google', label: 'Google Search Console code', type: 'text' },
            { name: 'bing', label: 'Bing Webmaster code', type: 'text' },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Interface text',
      admin: { initCollapsed: true },
      fields: [
        {
          // { <language>: { <phrase key>: text } }: this site's replacements for Design OS's
          // built-in interface phrases (src/lib/interface-text). One value for all languages, so
          // one language's replacement never falls back into another.
          name: 'interfaceText',
          type: 'json',
          label: false,
          admin: { components: { Field: '/src/editor/InterfaceTextField#InterfaceTextField' } },
          validate: (value: unknown) => {
            if (value == null) return true
            if (typeof value !== 'object' || Array.isArray(value)) return 'Invalid interface text.'
            for (const [language, phrases] of Object.entries(value)) {
              if (language === '_reviewed') {
                if (
                  !Array.isArray(phrases) ||
                  phrases.some((code) => !supportedLocales.some((l) => l.code === code))
                )
                  return 'Invalid reviewed languages.'
                continue
              }
              if (!supportedLocales.some((l) => l.code === language))
                return `Unknown language: ${language}.`
              if (!phrases || typeof phrases !== 'object' || Array.isArray(phrases))
                return 'Invalid interface text.'
              for (const [key, text] of Object.entries(phrases)) {
                const problem = overrideProblem(key, text)
                if (problem)
                  return `${localeLabel(language)} · “${englishText[key as TextKey]?.text ?? key}”: ${problem}`
              }
            }
            return true
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Page not found (404)',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'notFound',
          type: 'group',
          label: false,
          fields: [
            { name: 'heading', type: 'text', localized: true, defaultValue: 'Page not found' },
            {
              name: 'message',
              type: 'textarea',
              localized: true,
              defaultValue: 'The page you were looking for has moved or no longer exists.',
            },
          ],
        },
      ],
    },
  ],
}
export const Theme: GlobalConfig = {
  slug: 'theme',
  label: 'Theme tokens',
  admin: { group: 'Website' },
  access: publicAccess,
  versions: { max: 20 },
  fields: [
    {
      type: 'collapsible',
      label: 'Colours',
      admin: { initCollapsed: false },
      fields: [
        {
          type: 'row',
          fields: Object.entries(tokenDefaults).map(
            ([name, value]): Field => ({
              name,
              label: tokenInfo[name as TokenName].label,
              type: 'text',
              required: true,
              defaultValue: value,
              admin: {
                width: '50%',
                description: tokenInfo[name as TokenName].description,
                components: { Field: '/src/editor/ColorField#ColorField' },
              },
              validate: (v: unknown) =>
                validColor(v) || 'Use a six-digit hex colour, for example #333333.',
            }),
          ),
        },
        {
          name: 'contrastCheck',
          type: 'ui',
          admin: { components: { Field: '/src/editor/ContrastCheck#ContrastCheck' } },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Dark colours',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'colorModes',
          label: 'Colour modes',
          type: 'select',
          options: colorModes.map(({ value, label }) => ({ value, label })),
          defaultValue: 'light',
          required: true,
          admin: {
            description:
              "With dark colours, each visitor's device setting chooses light or dark, and a switch on the site lets them change it for their browser.",
          },
        },
        {
          name: 'dark',
          label: false,
          type: 'group',
          admin: { condition: (data) => data?.colorModes === 'light-dark' },
          fields: [
            {
              type: 'row',
              fields: Object.entries(darkTokenDefaults).map(
                ([name, value]): Field => ({
                  name,
                  label: `${tokenInfo[name as TokenName].label} (dark)`,
                  type: 'text',
                  defaultValue: value,
                  admin: {
                    width: '50%',
                    description: tokenInfo[name as TokenName].description,
                    components: { Field: '/src/editor/ColorField#ColorField' },
                  },
                  validate: (v: unknown) =>
                    v === null ||
                    v === undefined ||
                    v === '' ||
                    validColor(v) ||
                    'Use a six-digit hex colour, for example #333333.',
                }),
              ),
            },
            {
              name: 'darkContrastCheck',
              type: 'ui',
              admin: {
                components: {
                  Field: {
                    path: '/src/editor/ContrastCheck#ContrastCheck',
                    clientProps: { group: 'dark' },
                  },
                },
              },
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Fonts & weights',
      admin: { initCollapsed: false },
      fields: [
        {
          name: 'bodyFont',
          label: 'Body font',
          type: 'select',
          options: fontOptions,
          defaultValue: typographyDefaults.bodyFont,
          required: true,
        },
        {
          name: 'bodyFontFiles',
          label: 'Custom body font files',
          type: 'relationship',
          relationTo: 'fonts',
          hasMany: true,
          admin: {
            condition: (data) => data.bodyFont === 'custom',
            description:
              'Select the regular, bold and italic files from one font family, or its variable font file. You can create and upload a font here.',
          },
        },
        {
          name: 'headingFont',
          label: 'Heading font',
          type: 'select',
          options: fontOptions,
          defaultValue: typographyDefaults.headingFont,
          required: true,
        },
        {
          name: 'headingFontFiles',
          label: 'Custom heading font files',
          type: 'relationship',
          relationTo: 'fonts',
          hasMany: true,
          admin: {
            condition: (data) => data.headingFont === 'custom',
            description:
              'Choose files from one font family. Match the heading weight to a weight supported by your files.',
          },
        },
        {
          name: 'bodyWeight',
          label: 'Body weight',
          type: 'select',
          options: weightOptions,
          defaultValue: typographyDefaults.bodyWeight,
          required: true,
        },
        {
          name: 'headingWeight',
          label: 'Heading weight',
          type: 'select',
          options: weightOptions,
          defaultValue: typographyDefaults.headingWeight,
          required: true,
        },
        {
          name: 'emphasisWeight',
          label: 'Emphasis weight',
          type: 'select',
          options: weightOptions,
          defaultValue: typographyDefaults.emphasisWeight,
          required: true,
          admin: {
            description:
              'Used for bold/emphasised text. Choose a weight at least as heavy as the body weight.',
          },
        },
        {
          name: 'typographySample',
          type: 'ui',
          admin: {
            components: { Field: '/src/editor/TypographyPreview#TypographyPreview' },
          },
        },
      ],
    },
  ],
}
// A titled group of Search Strategy fields: [name, label, description]. Services and approved
// facts are links to records; the rest are free text.
const strategyGroup = (label: string, rows: [string, string, string | null][]): Field => ({
  type: 'collapsible',
  label,
  admin: { initCollapsed: false },
  fields: rows.map(([name, fieldLabel, description]): Field => {
    const admin = description ? { description } : {}
    if (name === 'services')
      return {
        name,
        label: fieldLabel,
        type: 'relationship',
        relationTo: 'services',
        hasMany: true,
        admin,
      }
    if (name === 'approvedFacts')
      return {
        name,
        label: fieldLabel,
        type: 'relationship',
        relationTo: 'approved-facts',
        hasMany: true,
        admin,
      }
    return { name, label: fieldLabel, type: 'textarea', admin }
  }),
})
export const SearchProfile: GlobalConfig = {
  slug: 'search-profile',
  label: 'Search Strategy',
  access: { read: authenticated, update: authenticated },
  versions: { max: 20 },
  admin: {
    group: 'Search & evidence',
    description:
      'What the site is for and who it serves. People and AI use this to plan pages and write copy; none of it is shown on the website.',
  },
  fields: [
    // Grouped for reading; the field names (used by the AI context) are unchanged.
    strategyGroup('Your business', [
      [
        'companyDescription',
        'What the company does',
        'Two or three plain sentences, as you would tell a new client.',
      ],
      [
        'proposition',
        'Why clients choose you',
        'The main promise or benefit, in one or two sentences.',
      ],
      ['differentiators', 'What sets you apart', 'One per line. Only things you can back up.'],
      ['services', 'Main services', null],
    ]),
    strategyGroup('Your clients', [
      [
        'audiences',
        'Who the site is for',
        'The kinds of people or roles you want to reach, one per line.',
      ],
      ['sectors', 'Sectors you work in', 'One per line, for example “Retail” or “Healthcare”.'],
      ['markets', 'Places you serve', 'Cities, regions or countries, one per line.'],
      [
        'customerQuestions',
        'Questions clients ask',
        'One per line: they become FAQs and page topics.',
      ],
    ]),
    strategyGroup('What the site should do', [
      [
        'objectives',
        'Goals for the website',
        'For example “more enquiries from mid-size firms”, one per line.',
      ],
      [
        'topics',
        'Topics to be known for',
        'Subjects you want search engines and AI to link to you, one per line.',
      ],
      [
        'searchIntents',
        'What people search for',
        'Phrases or needs that should lead to the site, one per line.',
      ],
    ]),
    strategyGroup('Voice and claims', [
      ['tone', 'Tone of voice', 'How the copy should sound, for example “plain, warm, no jargon”.'],
      [
        'approvedTerminology',
        'Words to use',
        'Preferred names and terms, one per line (for example “clients”, not “customers”).',
      ],
      [
        'prohibitedClaims',
        'Claims never to make',
        'One per line, for example “cheapest” or “guaranteed results”.',
      ],
      ['approvedFacts', 'Approved facts', null],
      [
        'researchNotes',
        'Research notes',
        'Anything else worth knowing: competitors, sources, ideas.',
      ],
    ]),
    {
      name: 'referenceURLs',
      label: 'Reference links',
      type: 'array',
      labels: { singular: 'Link', plural: 'Links' },
      admin: { description: 'Pages that may be used as sources. Only approved ones are used.' },
      fields: [
        { name: 'url', type: 'text', required: true },
        {
          name: 'approved',
          type: 'checkbox',
          defaultValue: false,
          access: { create: signOffField, update: signOffField },
        },
      ],
    },
    {
      name: 'allowSearchCrawlers',
      label: 'Allow search engines (Google, Bing and others)',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'allowAnswerEngines',
      label: 'Allow AI answer engines to read and cite the site',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description:
          'ChatGPT search, Perplexity, Claude and similar assistants fetching pages to answer questions and link to you.',
      },
    },
    {
      name: 'allowTrainingCrawlers',
      label: 'Allow AI model-training crawlers',
      type: 'checkbox',
      defaultValue: false,
    },
  ],
}
