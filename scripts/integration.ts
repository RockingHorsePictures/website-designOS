import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local')
  throw new Error('Integration tests require a local disposable database.')
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const payload = await getPayload({ config })
const suffix = Date.now()
const users = await payload.find({
  collection: 'users',
  where: { role: { equals: 'admin' } },
  limit: 1,
})
const admin = users.docs[0]
assert(admin, 'Seed an administrator first')
const testUser = await payload.create({
  collection: 'users',
  data: {
    name: 'Integration editor',
    email: `test-${suffix}@example.test`,
    password: `Test-only-${suffix}-complex`,
    role: 'editor',
  },
})
const editor = { ...testUser, collection: 'users' as const }
const page = await payload.create({
  collection: 'pages',
  data: {
    title: 'Published original',
    slug: `integration-${suffix}`,
    summary:
      'Integration fixture for validating publication, access controls and scheduled operations.',
    _status: 'published',
    demo: true,
  },
  user: editor,
  overrideAccess: false,
})
after(async () => {
  await payload.delete({ collection: 'pages', id: page.id })
  await payload.delete({ collection: 'users', id: testUser.id })
  await payload.destroy()
})

test('a draft revision stays private: the public version keeps the published title', async () => {
  await payload.update({
    collection: 'pages',
    id: page.id,
    draft: true,
    data: { title: 'Private revision', _status: 'draft' },
    overrideAccess: false,
    user: editor,
  })
  assert.equal(
    (
      await payload.findByID({
        collection: 'pages',
        id: page.id,
        draft: false,
        overrideAccess: false,
        user: editor,
      })
    ).title,
    'Published original',
  )
  assert.equal(
    (
      await payload.findByID({
        collection: 'pages',
        id: page.id,
        draft: true,
        overrideAccess: false,
        user: editor,
      })
    ).title,
    'Private revision',
  )
  const anonymousDraft = await payload
    .findByID({ collection: 'pages', id: page.id, draft: true, overrideAccess: false })
    .catch(() => null)
  assert(
    !anonymousDraft || anonymousDraft.title !== 'Private revision',
    'Anonymous requests must not obtain the draft revision',
  )
})

test('editors cannot create administrators or promote themselves', async () => {
  await assert.rejects(
    payload.create({
      collection: 'users',
      data: {
        name: 'Denied',
        email: `denied-${suffix}@example.test`,
        password: 'This-must-not-work',
        role: 'admin',
      },
      overrideAccess: false,
      user: editor,
    }),
  )
  await payload
    .update({
      collection: 'users',
      id: editor.id,
      data: { role: 'admin' },
      overrideAccess: false,
      user: editor,
    })
    .catch(() => null)
  assert.equal(
    (await payload.findByID({ collection: 'users', id: editor.id })).role,
    'editor',
    'Editors cannot promote themselves',
  )
})

test('an unpublished page is no longer public', async () => {
  const unpublished = await payload.update({
    collection: 'pages',
    id: page.id,
    data: { _status: 'draft' },
    overrideAccess: false,
    user: editor,
  })
  assert.equal(unpublished._status, 'draft')
  await assert.rejects(
    payload.findByID({ collection: 'pages', id: page.id, overrideAccess: false }),
  )
})

test('scheduled publish and scheduled unpublish run as jobs', async () => {
  await payload.jobs.queue({
    task: 'schedulePublish',
    input: {
      type: 'publish',
      doc: { relationTo: 'pages', value: page.id },
      user: { relationTo: 'users', value: admin.id },
    },
  })
  await payload.jobs.run({ allQueues: true })
  assert.equal(
    (
      await payload.findByID({
        collection: 'pages',
        id: page.id,
        user: editor,
        overrideAccess: false,
      })
    )._status,
    'published',
  )
  await payload.jobs.queue({
    task: 'schedulePublish',
    input: {
      type: 'unpublish',
      doc: { relationTo: 'pages', value: page.id },
      user: { relationTo: 'users', value: admin.id },
    },
  })
  await payload.jobs.run({ allQueues: true })
  await assert.rejects(
    payload.findByID({ collection: 'pages', id: page.id, overrideAccess: false }),
  )
})

// Web addresses: an empty slug is made from the title (unique, never an application path);
// Duplicate gives the copy the next free "-copy" address instead of Payload's " - Copy".
test('an empty address is made from the title, renaming keeps it, and Duplicate gives the next free -copy address', async () => {
  const made: { collection: 'pages' | 'services' | 'categories'; id: number }[] = []
  try {
    const titled = async (collection: 'pages' | 'services', title: string) => {
      const doc = await payload.create({
        collection,
        draft: true,
        data: { title, summary: 'Slug check.', _status: 'draft' } as never,
        user: editor,
        overrideAccess: false,
      })
      made.push({ collection, id: doc.id as number })
      return doc as unknown as { id: number; slug: string }
    }
    const first = await titled('pages', `Café & Bar — Soho ${suffix}`)
    assert.equal(first.slug, `cafe-and-bar-soho-${suffix}`)
    const second = await titled('pages', `Café & Bar — Soho ${suffix}`)
    assert.equal(second.slug, `cafe-and-bar-soho-${suffix}-2`, 'the next free address')
    assert.equal((await titled('pages', 'Admin')).slug.startsWith('admin-page'), true)
    const service = await titled('services', `Brand strategy ${suffix}`)
    assert.equal(service.slug, `brand-strategy-${suffix}`)
    // A typed address is kept; renaming keeps the address.
    const renamed = await payload.update({
      collection: 'services',
      id: service.id,
      draft: true,
      data: { title: 'Something else' },
      user: editor,
      overrideAccess: false,
    })
    assert.equal(renamed.slug, `brand-strategy-${suffix}`)
    const copy = await payload.duplicate({
      collection: 'pages',
      id: first.id,
      draft: true,
      user: editor,
      overrideAccess: false,
    })
    made.push({ collection: 'pages', id: copy.id as number })
    assert.equal(copy.slug, `cafe-and-bar-soho-${suffix}-copy`)
    const copy2 = await payload.duplicate({
      collection: 'pages',
      id: copy.id,
      draft: true,
      user: editor,
      overrideAccess: false,
    })
    made.push({ collection: 'pages', id: copy2.id as number })
    assert.equal(copy2.slug, `cafe-and-bar-soho-${suffix}-copy-2`, 'a copy of a copy')
    const category = await payload.create({
      collection: 'categories',
      data: { title: `News & views ${suffix}` } as never,
      user: editor,
      overrideAccess: false,
    })
    made.push({ collection: 'categories', id: category.id as number })
    assert.equal(category.slug, `news-and-views-${suffix}`)
  } finally {
    for (const { collection, id } of made.reverse())
      await payload.delete({ collection, id }).catch(() => undefined)
  }
})

// Changing a saved record's address leaves a redirect from the old one (EDITOR_GUIDE).
test('changing a saved address leaves a redirect from the old one', async () => {
  const made: { collection: 'services'; id: number }[] = []
  try {
    const moved = await payload.create({
      collection: 'services',
      data: {
        title: `Moving ${suffix}`,
        summary: 'Redirect check.',
        _status: 'published',
      } as never,
      user: editor,
      overrideAccess: false,
    })
    made.push({ collection: 'services', id: moved.id as number })
    await payload.update({
      collection: 'services',
      id: moved.id,
      data: { slug: `moved-${suffix}`, _status: 'published' } as never,
      user: editor,
      overrideAccess: false,
    })
    const redirect = await payload.find({
      collection: 'redirects',
      where: { from: { equals: `/services/moving-${suffix}` } },
      limit: 1,
    })
    assert.equal(
      redirect.docs[0]?.to,
      `/services/moved-${suffix}`,
      'a redirect from the old address',
    )
    await payload.delete({ collection: 'redirects', id: redirect.docs[0].id })
  } finally {
    for (const { collection, id } of made.reverse())
      await payload.delete({ collection, id }).catch(() => undefined)
  }
})
