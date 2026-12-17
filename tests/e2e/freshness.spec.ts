import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// E-E-A-T on Live: "Last updated" on a service, a person's signed-off review linked to their
// team page (and in structured data), and the author's bio after a post.
test('visitors see when content was updated, who reviewed it, and who wrote it', async ({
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
  const reviewer = await create('/api/team-members', {
    name: `Grace Reviewer ${stamp}`,
    role: 'Head of research',
    bio: `Grace has reviewed our work since 2010 (${stamp}).`,
    active: true,
  })
  const service = await create('/api/services', {
    title: `Audits ${stamp}`,
    summary: 'Independent accessibility audits.',
    lastReviewed: '2026-12-01T12:00:00.000Z',
    reviewedBy: reviewer.id,
    _status: 'published',
  })
  const post = await create('/api/posts', {
    title: `Field notes ${stamp}`,
    summary: 'What we learned this month.',
    authors: [reviewer.id],
    _status: 'published',
  })
  try {
    await publishWorkspace(page)
    await page.goto(`/services/${service.slug}`)
    const freshness = page.locator('.page-freshness')
    await expect(freshness.locator('time')).toContainText('Last updated')
    await expect(freshness).toContainText(`Reviewed by Grace Reviewer ${stamp} on`)
    await expect(freshness.getByRole('link', { name: `Grace Reviewer ${stamp}` })).toHaveAttribute(
      'href',
      `/team/${reviewer.slug}`,
    )
    const graph = (await page.locator('script[type="application/ld+json"]').allTextContents())
      .map((text) => JSON.parse(text) as { '@graph'?: Record<string, unknown>[] })
      .flatMap((schema) => schema['@graph'] ?? [])
    expect(graph.find((n) => n['@type'] === 'WebPage')).toMatchObject({
      lastReviewed: expect.stringMatching(/^2026-12-01/),
      reviewedBy: { '@id': new URL(`/team/${reviewer.slug}#person`, page.url()).href },
    })

    await page.goto(`/blog/${post.slug}`)
    const bios = page.locator('.author-bios')
    await expect(bios.getByRole('heading', { name: 'About the author' })).toBeVisible()
    await expect(bios).toContainText(`Grace has reviewed our work since 2010 (${stamp}).`)
    // Published today and not changed since: no separate "Last updated".
    await expect(page.locator('.page-freshness')).toHaveCount(0)
  } finally {
    await page.request.delete(`/api/posts/${post.id}`, { headers })
    await page.request.delete(`/api/services/${service.id}`, { headers })
    await page.request.delete(`/api/team-members/${reviewer.id}`, { headers })
    await publishWorkspace(page)
  }
})
