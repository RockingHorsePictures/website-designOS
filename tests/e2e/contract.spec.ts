import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { contractFixture } from '../../src/editor/registry/fixture'
import { login } from './auth'
import { publishWorkspace } from './helpers'

// The contract fixture page (src/editor/registry/fixture.ts): every section, with its variants,
// renders on Live and passes WCAG 2.2 AA checks at phone and desktop widths. It creates the image,
// form and reusable block it shows, so it doesn't depend on the starter's demo content. Lists of
// records (services, team, work, clients, posts) need at least one published record each.
test('every section renders and passes accessibility checks at phone and desktop widths', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc as { id: number }
  }
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: `fixture-${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 1600, height: 900, channels: 3, background: '#4a6b8a' },
        })
          .png()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt: 'A sample image' }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const image = (await uploaded.json()).doc as { id: number }
  const form = await create('/api/forms', {
    title: `Fixture form ${stamp}`,
    fields: [
      { label: 'Name', name: 'name', type: 'text', required: true, width: 'full' },
      { label: 'Email', name: 'email', type: 'email', required: true, width: 'full' },
    ],
  })
  const block = await create('/api/blocks', {
    title: `Fixture block ${stamp}`,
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
  const fact = await create('/api/approved-facts', {
    statement: `A sample fact that can be cited (${stamp}).`,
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
  const composition = contractFixture({
    image: image.id,
    form: form.id,
    block: block.id,
    fact: fact.id,
  })
  const page_ = await create('/api/pages', {
    title: `Contract fixture ${stamp}`,
    slug: `contract-fixture-${stamp}`,
    summary: 'Every section, for contract tests.',
    _status: 'published',
    composition,
  })
  try {
    await publishWorkspace(page)
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/contract-fixture-${stamp}`)
      // Every top-level section is on the page.
      for (const section of composition.content)
        await expect(
          page.locator(`#${section.props.anchor}`),
          `${section.type} (${section.props.anchor}) is shown`,
        ).toHaveCount(1)
      // Nothing runs off the side of a phone.
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(
        violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
      ).toEqual([])
      await page.screenshot({ path: testInfo.outputPath(`fixture-${width}.png`), fullPage: true })
    }
  } finally {
    await page.request.delete(`/api/pages/${page_.id}`, { headers })
    await page.request.delete(`/api/blocks/${block.id}`, { headers })
    await page.request.delete(`/api/forms/${form.id}`, { headers })
    await page.request.delete(`/api/approved-facts/${fact.id}`, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${image.id}`, { headers })
  }
})
