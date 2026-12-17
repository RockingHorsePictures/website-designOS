import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Citations on Live: a verified fact a person marked "Can be cited on the website" shows with its
// public source and as `citation` markup; a fact that can't be cited, and every internal note,
// stays out of the page.
test('pages cite approved facts with their public sources, and nothing private', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc as { id: number; slug: string }
  }
  const fact = (statement: string, citable: boolean) =>
    create('/api/approved-facts', {
      statement,
      category: 'result',
      sourceNote: `PRIVATE source note ${stamp}`,
      notes: `PRIVATE internal note ${stamp}`,
      verification: 'verified',
      citable,
      publicSource: {
        title: `Accessibility report ${stamp}`,
        publisher: 'Example Institute',
        url: 'https://example.com/report',
        date: '2026-03-01T12:00:00.000Z',
      },
    })
  // A fact that can be cited needs its public source's title.
  const refused = await page.request.post('/api/approved-facts', {
    headers,
    data: {
      statement: 'No source',
      category: 'other',
      sourceNote: 'n',
      verification: 'verified',
      citable: true,
    },
  })
  expect(refused.status()).toBe(400)
  const cited = await fact(`We audited 120 public-sector websites (${stamp}).`, true)
  const hidden = await fact(`An internal-only figure (${stamp}).`, false)
  const page_ = await create('/api/pages', {
    title: `Results ${stamp}`,
    slug: `results-${stamp}`,
    summary: 'What our audits found.',
    _status: 'published',
    composition: {
      root: { props: {} },
      content: [
        { type: 'Citation', props: { id: 'cite', factId: cited.id } },
        { type: 'Citation', props: { id: 'hidden', factId: hidden.id } },
        {
          type: 'Sources',
          props: {
            id: 'sources',
            heading: 'Sources',
            items: [{ factId: cited.id }, { factId: hidden.id }],
          },
        },
      ],
    },
  })
  try {
    await publishWorkspace(page)
    await page.goto(`/results-${stamp}`)
    const citation = page.locator('.section-citation')
    await expect(citation).toHaveCount(1)
    await expect(citation.locator('blockquote')).toHaveText(
      `We audited 120 public-sector websites (${stamp}).`,
    )
    await expect(citation.locator('figcaption')).toContainText('Example Institute')
    await expect(
      citation.getByRole('link', { name: `Accessibility report ${stamp}` }),
    ).toHaveAttribute('href', 'https://example.com/report')
    await expect(page.locator('.section-sources li')).toHaveCount(1)
    const html = await page.content()
    expect(html).not.toContain('internal-only figure')
    expect(html).not.toContain('PRIVATE')
    const graph = (await page.locator('script[type="application/ld+json"]').allTextContents())
      .map((text) => JSON.parse(text) as { '@graph'?: Record<string, unknown>[] })
      .flatMap((schema) => schema['@graph'] ?? [])
    expect(graph.find((n) => n['@type'] === 'WebPage')?.citation).toEqual([
      {
        '@type': 'CreativeWork',
        name: `Accessibility report ${stamp}`,
        publisher: { '@type': 'Organization', name: 'Example Institute' },
        url: 'https://example.com/report',
        datePublished: '2026-03-01',
      },
    ])
  } finally {
    await page.request.delete(`/api/pages/${page_.id}`, { headers })
    await page.request.delete(`/api/approved-facts/${cited.id}`, { headers })
    await page.request.delete(`/api/approved-facts/${hidden.id}`, { headers })
    await publishWorkspace(page)
  }
})
