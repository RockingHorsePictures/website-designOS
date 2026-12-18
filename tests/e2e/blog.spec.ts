import { expect, test } from '../support/test'
import sharp from 'sharp'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// The blog as released: reading time, authors linked to their pages, previous/next by date,
// suggested posts from the same category, author pages listing their posts, and an RSS feed
// in date order with full text, authors, categories and the lead image
// (src/components/site/Blog.tsx, src/public-site/pages.tsx, src/public-site/feed.ts).
const block = { format: '', indent: 0, version: 1, direction: 'ltr' as const }
const text = (value: string, format = 0) => ({
  type: 'text',
  text: value,
  format,
  detail: 0,
  mode: 'normal',
  style: '',
  version: 1,
})
const body = (...paragraphs: (string | ReturnType<typeof text>[])[]) => ({
  root: {
    ...block,
    type: 'root',
    children: paragraphs.map((p) => ({
      ...block,
      type: 'paragraph',
      textFormat: 0,
      children: typeof p === 'string' ? [text(p)] : p,
    })),
  },
})

test('posts, author pages and the feed', async ({ page, undo }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `blog-${Date.now()}`
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc as { id: number; slug?: string }
  }
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: `${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 64, height: 48, channels: 3, background: '#663399' },
        })
          .png()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt: `Lead ${stamp}` }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const media = (await uploaded.json()).doc as { id: number }
  const category = await create('/api/categories', {
    title: `Notes ${stamp}`,
    slug: `${stamp}-notes`,
  })
  const author = await create('/api/team-members', { name: `Ada ${stamp}`, role: 'Writer' })
  // The address is made from the name.
  expect(author.slug).toBe(`ada-${stamp}`)
  const ids: number[] = []
  undo(async () => {
    for (const id of ids) await page.request.delete(`/api/posts/${id}`, { headers })
    await page.request.delete(`/api/team-members/${author.id}`, { headers })
    await page.request.delete(`/api/categories/${category.id}`, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${media.id}`, { headers })
  })
  const post = async (n: number, extra: Record<string, unknown>) => {
    const doc = await create('/api/posts', {
      title: `Post ${n} ${stamp}`,
      slug: `${stamp}-${n}`,
      summary: `Summary ${n}.`,
      date: `2099-0${n}-01T00:00:00.000Z`,
      categories: [category.id],
      ...extra,
    })
    ids.push(doc.id)
    return doc
  }
  // About three minutes to read, with formatting and markup-like text that must be escaped.
  await post(1, {
    authors: [author.id],
    heroMedia: { image: media.id },
    body: body(Array(660).fill('word').join(' '), [text('Bold & <brave>', 1)]),
  })
  await post(2, { body: body('A short one.') })
  await post(3, { authors: [author.id], body: body('The newest.') })
  await publishWorkspace(page)

  // The middle post: neighbours by date, and suggestions from its category.
  await page.goto(`/blog/${stamp}-2`)
  const main = page.locator('main')
  await expect(main.locator('.meta')).toContainText('1 min read')
  const pager = main.getByRole('navigation', { name: 'More posts' })
  await expect(pager.getByRole('link', { name: `Newer post Post 3 ${stamp}` })).toHaveAttribute(
    'href',
    `/blog/${stamp}-3`,
  )
  await expect(pager.getByRole('link', { name: `Older post Post 1 ${stamp}` })).toHaveAttribute(
    'href',
    `/blog/${stamp}-1`,
  )
  const related = main.locator('.related-posts li')
  await expect(related).toHaveText([`Post 3 ${stamp}`, `Post 1 ${stamp}`])

  // The long post: its author links to their page, and it takes three minutes.
  await page.goto(`/blog/${stamp}-1`)
  await expect(main.locator('.meta')).toContainText('3 min read')
  await main.getByRole('link', { name: `Ada ${stamp}` }).click()
  await expect(page).toHaveURL(new RegExp(`/team/ada-${stamp}$`))
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Ada ${stamp}`)
  await expect(
    main
      .locator('section', { has: page.getByRole('heading', { name: `Posts by Ada ${stamp}` }) })
      .locator('li a'),
  ).toHaveText([`Post 3 ${stamp}`, `Post 1 ${stamp}`])
  const schema = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').last().textContent()) || '{}',
  )
  const profile = schema['@graph'].find((n: { '@type': string }) => n['@type'] === 'ProfilePage')
  expect(profile.mainEntity).toMatchObject({
    '@type': 'Person',
    name: `Ada ${stamp}`,
    jobTitle: 'Writer',
  })
  // The team page links to them.
  await page.goto('/team')
  await expect(main.getByRole('link', { name: `Ada ${stamp}` })).toHaveAttribute(
    'href',
    `/team/ada-${stamp}`,
  )
  // A person who isn't there is not found.
  expect((await page.request.get(`/team/nobody-${stamp}`)).status()).toBe(404)
  // The saved Preview has the same person's page, and the category's page lists its posts.
  await page.goto(`/preview/team/ada-${stamp}`)
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Ada ${stamp}`)
  await page.goto(`/preview/blog/category/${stamp}-notes`)
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Notes ${stamp}`)
  for (const n of [1, 2, 3])
    await expect(main.getByRole('link', { name: `Post ${n} ${stamp}` })).toHaveAttribute(
      'href',
      `/preview/blog/${stamp}-${n}`,
    )

  // The feed: newest by date first, with full text (escaped), author, category and image.
  const feed = await page.request.get('/blog/feed.xml')
  expect(feed.ok()).toBe(true)
  const xml = await feed.text()
  const items = xml.split('<item>').slice(1)
  expect(items[0]).toContain(`<title>Post 3 ${stamp}</title>`)
  const first = items.find((i) => i.includes(`<title>Post 1 ${stamp}</title>`))!
  expect(first).toContain(`<dc:creator>Ada ${stamp}</dc:creator>`)
  expect(first).toContain(`<category>Notes ${stamp}</category>`)
  expect(first).toContain('<content:encoded>&lt;p&gt;word word')
  expect(first).toContain('&lt;strong&gt;Bold &amp;amp; &amp;lt;brave&amp;gt;&lt;/strong&gt;')
  expect(first).toMatch(
    /<enclosure url="http[^"]+\/api\/release-files\/[^"]+\.png" type="image\/png" length="\d+"\/>/,
  )
  expect(xml).toContain('xmlns:content="http://purl.org/rss/1.0/modules/content/"')
})

test('a new person’s web address follows their name @mobile', async ({ page }, info) => {
  await login(page)
  await page.goto('/admin/collections/team-members/create')
  const name = page.getByLabel('Name')
  const address = page.getByLabel('Web address')
  await expect(async () => {
    await name.fill('Grace Hopper-Smith')
    await expect(address).toHaveValue('grace-hopper-smith', { timeout: 2000 })
  }).toPass()
  await page.screenshot({ path: info.outputPath('team-member-address.png'), fullPage: true })
})
