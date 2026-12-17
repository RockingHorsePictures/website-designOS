import nextEnv from '@next/env'
import type { Where } from 'payload'
nextEnv.loadEnvConfig(process.cwd())
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
if (process.env.SITE_ENV === 'production' || process.env.DATABASE_ENV === 'production')
  throw new Error('Demo seeding is forbidden in production.')
if (!process.env.SEED_PASSWORD) throw new Error('Set SEED_PASSWORD before seeding.')
const payload = await getPayload({ config })
const users = await payload.find({ collection: 'users', limit: 1 })
if (!users.totalDocs)
  await payload.create({
    collection: 'users',
    data: {
      name: 'Demo administrator',
      email: process.env.SEED_EMAIL || 'editor@example.test',
      password: process.env.SEED_PASSWORD,
      role: 'admin',
    },
  })
// Automated tests sign in with a code made from this known secret (a local test database only).
if (process.env.SITE_ENV === 'local' && process.env.SEED_TOTP_SECRET) {
  const { seal } = await import('../src/lib/auth/two-factor')
  const seeded = await payload.find({
    collection: 'users',
    where: { email: { equals: process.env.SEED_EMAIL || 'editor@example.test' } },
    limit: 1,
    showHiddenFields: true,
  })
  const user = seeded.docs[0] as
    | { id: number; totpEnabledAt?: string | null; tourCompletedAt?: string | null }
    | undefined
  // Tests drive the admin directly; tests/e2e/tour.spec.ts shows the first sign-in tour itself.
  if (user && !user.tourCompletedAt)
    await payload.db.updateOne({
      collection: 'users',
      id: user.id,
      data: { tourCompletedAt: new Date().toISOString() },
      returning: false,
    })
  if (user && !user.totpEnabledAt)
    await payload.db.updateOne({
      collection: 'users',
      id: user.id,
      data: {
        totpSecret: seal(process.env.SEED_TOTP_SECRET),
        totpEnabledAt: new Date().toISOString(),
      },
      returning: false,
    })
}
const pages = await payload.find({ collection: 'pages', where: { slug: { equals: 'home' } } })
if (!pages.totalDocs)
  await payload.create({
    collection: 'pages',
    data: {
      title: 'CMS foundation demonstration',
      slug: 'home',
      demo: true,
      summary:
        'Demo content only. This neutral page proves that published Payload content reaches the frontend.',
      _status: 'published',
    },
  })
const serviceIDs: number[] = []
for (let n = 1; n <= 3; n++) {
  const found = await payload.find({
    collection: 'services',
    where: { slug: { equals: `demo-service-${n}` } },
  })
  const doc =
    found.docs[0] ||
    (await payload.create({
      collection: 'services',
      data: {
        title: `Demo service ${n}`,
        slug: `demo-service-${n}`,
        summary:
          'Representative service record for testing structured content, relationships and publishing. Not a company claim.',
        demo: true,
        _status: 'published',
      },
    }))
  serviceIDs.push(doc.id)
}
const clients = await payload.find({
  collection: 'clients',
  where: { name: { equals: 'Demo client — not a real client' } },
})
const client =
  clients.docs[0] ||
  (await payload.create({
    collection: 'clients',
    data: { name: 'Demo client — not a real client', demo: true },
  }))
for (let n = 1; n <= 3; n++) {
  const found = await payload.find({
    collection: 'case-studies',
    where: { slug: { equals: `demo-project-${n}` } },
  })
  if (!found.totalDocs)
    await payload.create({
      collection: 'case-studies',
      data: {
        title: `Demo project ${n}`,
        slug: `demo-project-${n}`,
        summary:
          'Representative project record for testing case-study creation, relationships, metadata and preview. Not a real project.',
        client: client.id,
        services: [serviceIDs[n - 1]],
        demo: true,
        featured: true,
        _status: 'published',
      },
    })
}
for (let n = 1; n <= 6; n++) {
  const found = await payload.find({
    collection: 'team-members',
    where: { name: { equals: `Demo person ${n}` } },
  })
  if (!found.totalDocs)
    await payload.create({
      collection: 'team-members',
      data: {
        name: `Demo person ${n}`,
        slug: `demo-person-${n}`,
        role: 'Example role',
        bio: 'Demo team record for testing variable team counts.',
        active: true,
        demo: true,
      },
    })
}
const existingSettings = await payload.findGlobal({ slug: 'site-settings' })
if (!existingSettings.companyName) {
  await payload.updateGlobal({
    slug: 'site-settings',
    data: {
      companyName: 'Design OS demonstration',
      description: 'Neutral test environment for the company website editing foundation.',
      footerText: 'Foundation demonstration only. Final website design is a separate phase.',
    },
  })
  await payload.updateGlobal({
    slug: 'navigation',
    data: {
      primary: [
        { label: 'Home', url: '/' },
        { label: 'Case studies', url: '/case-studies' },
        { label: 'Services', url: '/services' },
        { label: 'Team', url: '/team' },
      ],
    },
  })
  await payload.updateGlobal({ slug: 'theme', data: {} })
  await payload.updateGlobal({
    slug: 'search-profile',
    data: {
      companyDescription:
        'Demo environment only. Supply verified company facts during the later content stage.',
    },
  })
}
const home = (await payload.find({ collection: 'pages', where: { slug: { equals: 'home' } } }))
  .docs[0]
if (
  home &&
  (!home.composition ||
    typeof home.composition !== 'object' ||
    !('content' in home.composition) ||
    !(home.composition.content as unknown[])?.length)
)
  await payload.update({
    collection: 'pages',
    id: home.id,
    data: {
      demo: true,
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Intro',
            props: {
              id: 'intro-demo',
              heading: 'Editing proof',
              body: 'This introduction is stored in Payload. Use the page composer to edit it and save.',
              style: 'plain',
            },
          },
          {
            type: 'SelectedProjects',
            props: {
              id: 'projects-demo',
              heading: 'Structured case-study references',
              mode: 'featured',
              projectIds: [],
              limit: 3,
            },
          },
          {
            type: 'CallToAction',
            props: {
              id: 'cta-demo',
              heading: 'Continue the test',
              body: 'Visit a structured service page.',
              label: 'Browse demo services',
              href: '/services',
            },
          },
        ],
      },
    },
  })
// Find the demo image by its fixture marker, not its exact filename: when a file of that name is
// already in storage (an earlier local database), the upload is stored as demo-swatch-1.png etc.
const demoSwatch: Where = {
  and: [{ demo: { equals: true } }, { filename: { like: 'demo-swatch' } }],
}
const media = await payload.find({ collection: 'media', where: demoSwatch, limit: 1 })
if (!media.totalDocs) {
  const { default: sharp } = await import('sharp')
  const image = await sharp({
    create: { width: 64, height: 64, channels: 3, background: '#cccccc' },
  })
    .png()
    .toBuffer()
  await payload.create({
    collection: 'media',
    data: {
      alt: 'Grey square used to test image delivery',
      demo: true,
      caption: 'Demo media fixture',
    },
    file: { data: image, name: 'demo-swatch.png', size: image.length, mimetype: 'image/png' },
  })
}
// A demo page using every base section, so editors and tests can see the full library.
const library = await payload.find({
  collection: 'pages',
  where: { slug: { equals: 'section-library' } },
})
if (!library.totalDocs) {
  const swatch = (await payload.find({ collection: 'media', where: demoSwatch, limit: 1 })).docs[0]
  const image = { image: swatch?.id ?? null, alt: '', decorative: false }
  const none = { image: null, alt: '', decorative: false }
  const demoText = 'Demo text. Replace with approved copy.'
  await payload.create({
    collection: 'pages',
    data: {
      title: 'Section library',
      slug: 'section-library',
      demo: true,
      summary: 'Demo page showing every base section. Not a proposed website design.',
      _status: 'published',
      composition: {
        root: { props: { pageHeader: 'default' } },
        content: [
          {
            type: 'Hero',
            props: {
              id: 'lib-hero',
              eyebrow: 'Demo',
              heading: 'Hero section',
              body: demoText,
              media: image,
              primary: { label: 'Browse demo services', href: '/services' },
              secondary: { label: '', href: '' },
              layout: 'split',
            },
          },
          {
            type: 'Text',
            props: {
              id: 'lib-text',
              heading: 'Text section',
              body: `${demoText}

## A subheading

- A list item
- Another item with a [link to the team](/team)`,
              width: 'narrow',
            },
          },
          {
            type: 'TextMedia',
            props: {
              id: 'lib-text-media',
              heading: 'Text and image',
              body: demoText,
              media: image,
              link: { label: '', href: '' },
              mediaPosition: 'end',
            },
          },
          {
            type: 'Features',
            props: {
              id: 'lib-features',
              heading: 'Feature list',
              intro: '',
              columns: '3',
              items: [1, 2, 3].map((n) => ({
                title: `Feature ${n}`,
                body: demoText,
                link: { label: '', href: '' },
                media: none,
              })),
            },
          },
          {
            type: 'Services',
            props: {
              id: 'lib-services',
              heading: 'Services section',
              mode: 'all',
              serviceIds: [],
              limit: 6,
            },
          },
          {
            type: 'Team',
            props: {
              id: 'lib-team',
              heading: 'Team section',
              mode: 'all',
              memberIds: [],
              limit: 6,
            },
          },
          {
            type: 'Logos',
            props: { id: 'lib-logos', heading: 'Client logos', mode: 'all', clientIds: [] },
          },
          {
            type: 'FAQ',
            props: {
              id: 'lib-faq',
              heading: 'Questions and answers',
              items: [
                {
                  question: 'Is this real content?',
                  answer: 'No. It is demo content for testing the section library.',
                },
                { question: 'Can editors change it?', answer: 'Yes, in the page composer.' },
              ],
              structuredData: true,
            },
          },
          {
            type: 'Gallery',
            props: {
              id: 'lib-gallery',
              heading: 'Gallery',
              items: [{ media: image, caption: 'Demo image' }],
            },
          },
          {
            type: 'Contact',
            props: {
              id: 'lib-contact',
              heading: 'Contact',
              body: demoText,
              showDetails: true,
              form: true,
              submitLabel: 'Send',
              successMessage: 'Thank you. This is a demo form.',
            },
          },
        ],
      },
    },
  })
}
// Demo blog, form, reusable block and a page using the layout sections.
const demoText = 'Demo text. Replace with approved copy.'
const category =
  (await payload.find({ collection: 'categories', where: { slug: { equals: 'demo-news' } } }))
    .docs[0] ||
  (await payload.create({
    collection: 'categories',
    data: { title: 'Demo news', slug: 'demo-news', description: 'Demo category.' },
  }))
if (
  !(await payload.find({ collection: 'posts', where: { slug: { equals: 'demo-post' } } })).totalDocs
)
  await payload.create({
    collection: 'posts',
    data: {
      title: 'Demo post',
      slug: 'demo-post',
      demo: true,
      summary:
        'Demo blog post for testing the blog, feeds and structured data. Not a real article.',
      categories: [category.id],
      _status: 'published',
    },
  })
const form =
  (await payload.find({ collection: 'forms', where: { title: { equals: 'Demo enquiry form' } } }))
    .docs[0] ||
  (await payload.create({
    collection: 'forms',
    data: {
      title: 'Demo enquiry form',
      fields: [
        { label: 'Name', name: 'name', type: 'text', required: true, width: 'half' },
        { label: 'Email', name: 'email', type: 'email', required: true, width: 'half' },
        {
          label: 'Budget',
          name: 'budget',
          type: 'select',
          options: [
            { label: 'Under £5k', value: 'small' },
            { label: '£5k or more', value: 'large' },
          ],
        },
        { label: 'Project details', name: 'message', type: 'textarea', required: true },
        { label: 'I agree to be contacted', name: 'consent', type: 'checkbox', required: true },
      ],
      submitLabel: 'Send enquiry',
      successMessage: 'Thank you. This is a demo form.',
    },
  }))
const block =
  (
    await payload.find({
      collection: 'blocks',
      where: { title: { equals: 'Demo call to action' } },
    })
  ).docs[0] ||
  (await payload.create({
    collection: 'blocks',
    data: {
      title: 'Demo call to action',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'CallToAction',
            props: {
              id: 'block-cta',
              heading: 'Reusable call to action',
              body: 'This block is edited once and shown on many pages.',
              label: 'Browse demo services',
              href: '/services',
            },
          },
        ],
      },
    },
  }))
if (
  !(await payload.find({ collection: 'pages', where: { slug: { equals: 'layout-library' } } }))
    .totalDocs
)
  await payload.create({
    collection: 'pages',
    data: {
      title: 'Layout library',
      slug: 'layout-library',
      demo: true,
      summary: 'Demo page showing layout, pricing, blog, form, embed and reusable sections.',
      _status: 'published',
      composition: {
        root: { props: { pageHeader: 'default' } },
        content: [
          {
            type: 'Columns',
            props: {
              id: 'lay-columns',
              layout: '1-1',
              align: 'start',
              motion: 'rise',
              first: [
                {
                  type: 'Text',
                  props: {
                    id: 'lay-col-a',
                    heading: 'First column',
                    body: demoText,
                    width: 'wide',
                  },
                },
              ],
              second: [
                {
                  type: 'Text',
                  props: {
                    id: 'lay-col-b',
                    heading: 'Second column',
                    body: demoText,
                    width: 'wide',
                  },
                },
              ],
              third: [],
            },
          },
          {
            type: 'Steps',
            props: {
              id: 'lay-steps',
              heading: 'Steps',
              intro: '',
              items: [1, 2, 3].map((n) => ({ title: `Step ${n}`, body: demoText })),
            },
          },
          {
            type: 'Pricing',
            props: {
              id: 'lay-pricing',
              heading: 'Pricing',
              intro: '',
              note: 'Demo prices.',
              plans: [
                {
                  name: 'Starter',
                  price: '£0',
                  period: 'per month',
                  description: demoText,
                  features: 'One\nTwo',
                  link: { label: 'Choose Starter', href: '/#contact' },
                  highlighted: false,
                },
                {
                  name: 'Pro',
                  price: '£49',
                  period: 'per month',
                  description: demoText,
                  features: 'One\nTwo\nThree',
                  link: { label: 'Choose Pro', href: '/#contact' },
                  highlighted: true,
                },
              ],
            },
          },
          {
            type: 'Posts',
            props: {
              id: 'lay-posts',
              heading: 'From the blog',
              mode: 'latest',
              categoryId: null,
              postIds: [],
              limit: 3,
            },
          },
          { type: 'GlobalBlock', props: { id: 'lay-block', blockId: block.id } },
          {
            type: 'Embed',
            props: {
              id: 'lay-embed',
              title: 'Demo map',
              url: 'https://www.openstreetmap.org/export/embed.html?bbox=-0.13%2C51.50%2C-0.12%2C51.51',
              aspect: '16:9',
              caption: '',
            },
          },
          {
            type: 'Form',
            props: { id: 'lay-form', heading: 'Enquiry form', body: '', formId: form.id },
          },
        ],
      },
    },
  })
if (process.env.SITE_ENV === 'local') {
  const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
  if (!state.previewRelease) {
    const { changePublication, releaseID } = await import('../src/lib/releases')
    const admin = (
      await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 })
    ).docs[0]
    await changePublication(payload, { ...admin, collection: 'users' }, 'preview', null)
    const preview = await payload.findGlobal({ slug: 'publication', depth: 0 })
    await changePublication(
      payload,
      { ...admin, collection: 'users' },
      'publish',
      releaseID(preview.previewRelease),
    )
  }
}
await payload.destroy()
console.log('Demo seed complete.')
process.exit(0)
