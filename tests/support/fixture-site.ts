import { expect, type Page } from '@playwright/test'
import sharp from 'sharp'
import { contractFixture } from '../../src/editor/registry/fixture'
import { publishWorkspace } from './helpers'

// The contract fixture page (src/editor/registry/fixture.ts) on Live, with everything it shows made
// here: an image, a form, a reusable block, a citable fact, and one record for each list (client,
// service, project, person, post), which the fixture's lists show alone. Words and slugs are
// fixed under `name`, so nothing depends on the starter's demo content or on what other tests
// leave behind, and a run that stopped early is replaced by the next one. Call `remove` when done.
export async function fixtureSite(page: Page, name: 'visual' | 'contract') {
  const Name = name[0].toUpperCase() + name.slice(1)
  const headers = { Origin: new URL(page.url()).origin }
  const made: string[] = []
  const api = async (path: string) => (await page.request.get(path)).json()
  const fresh = async (collection: string, key: string, data: Record<string, unknown>) => {
    const old = await api(
      `/api/${collection}?where[${key}][equals]=${encodeURIComponent(String(data[key]))}&depth=0`,
    )
    for (const doc of old.docs ?? [])
      await page.request.delete(`/api/${collection}/${doc.id}`, { headers })
    const response = await page.request.post(`/api/${collection}`, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    const doc = (await response.json()).doc as { id: number }
    made.unshift(`/api/${collection}/${doc.id}`)
    return doc.id
  }

  const alt = `${Name} fixture image`
  const old = await api(`/api/media?where[alt][equals]=${encodeURIComponent(alt)}&depth=0`)
  for (const doc of old.docs ?? []) await page.request.delete(`/api/media/${doc.id}`, { headers })
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: `${name}-fixture.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 1600, height: 900, channels: 3, background: '#4a6b8a' },
        })
          .png()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const image = (await uploaded.json()).doc.id as number
  const remove = async () => {
    for (const path of made) await page.request.delete(path, { headers })
    // The image goes once no release in use shows it.
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${image}`, { headers })
  }

  try {
    const summary = 'A record with fixed words, so its picture stays the same between runs.'
    const client = await fresh('clients', 'name', { name: `${Name} client` })
    const service = await fresh('services', 'slug', {
      title: `${Name} service`,
      slug: `${name}-service`,
      summary,
      _status: 'published',
    })
    const project = await fresh('case-studies', 'slug', {
      title: `${Name} project`,
      slug: `${name}-project`,
      summary,
      client,
      services: [service],
      _status: 'published',
    })
    const person = await fresh('team-members', 'slug', {
      name: `${Name} person`,
      slug: `${name}-person`,
      role: 'Example role',
      bio: summary,
      active: true,
    })
    const category = await fresh('categories', 'slug', {
      title: `${Name} news`,
      slug: `${name}-news`,
      description: `A category for the ${name} test.`,
    })
    const post = await fresh('posts', 'slug', {
      title: `${Name} post`,
      slug: `${name}-post`,
      summary,
      categories: [category],
      _status: 'published',
    })
    const form = await fresh('forms', 'title', {
      title: `${Name} fixture form`,
      fields: [
        { label: 'Name', name: 'name', type: 'text', required: true, width: 'full' },
        { label: 'Email', name: 'email', type: 'email', required: true, width: 'full' },
      ],
    })
    const block = await fresh('blocks', 'title', {
      title: `${Name} fixture block`,
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Intro',
            props: {
              id: 'block-intro',
              heading: 'Reusable block',
              body: 'Shown on many pages.',
              style: 'plain',
            },
          },
        ],
      },
    })
    const fact = await fresh('approved-facts', 'statement', {
      statement: 'A sample fact that can be cited.',
      category: 'other',
      sourceNote: 'Internal note',
      verification: 'verified',
      citable: true,
      publicSource: {
        title: 'A sample report',
        publisher: 'A Publisher',
        url: 'https://example.com',
      },
    })
    const composition = contractFixture({ image, form, block, fact })
    const chosen: Record<string, [string, number[]]> = {
      Logos: ['clientIds', [client]],
      Services: ['serviceIds', [service]],
      Team: ['memberIds', [person]],
      SelectedProjects: ['projectIds', [project]],
      Posts: ['postIds', [post]],
    }
    for (const section of composition.content) {
      const list = chosen[section.type]
      if (list) Object.assign(section.props, { mode: 'manual', [list[0]]: list[1] })
    }
    await fresh('pages', 'slug', {
      title: `${Name} fixture`,
      slug: `${name}-fixture`,
      summary:
        name === 'visual'
          ? 'Every section, for visual regression tests.'
          : 'Every section, for contract tests.',
      _status: 'published',
      composition,
    })
    await publishWorkspace(page)
    return {
      composition,
      // Each record template, as a visitor opens it.
      paths: {
        fixture: `/${name}-fixture`,
        service: `/services/${name}-service`,
        'case-study': `/case-studies/${name}-project`,
        post: `/blog/${name}-post`,
        'team-member': `/team/${name}-person`,
      },
      remove,
    }
  } catch (error) {
    await remove()
    throw error
  }
}
