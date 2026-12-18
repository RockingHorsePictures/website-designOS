import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Nested pages (src/lib/page-paths.ts): a page under another lives at the parent's address plus
// its own, with breadcrumbs through its parents; asked for anywhere else, it sends visitors to
// where it is.
test('a page under another lives at its parent’s address', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `nest-${Date.now()}`
  const create = async (data: Record<string, unknown>) => {
    const response = await page.request.post('/api/pages', { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc as { id: number; path?: string }
  }
  const parent = await create({
    title: `About ${stamp}`,
    slug: `${stamp}-about`,
    summary: 'Parent.',
  })
  const child = await create({
    title: `Team ${stamp}`,
    slug: `${stamp}-team`,
    summary: 'Child.',
    parent: parent.id,
  })
  expect(child.path).toBe(`${stamp}-about/${stamp}-team`)
  try {
    await publishWorkspace(page)
    for (const prefix of ['', '/preview']) {
      await page.goto(`${prefix}/${stamp}-about/${stamp}-team`)
      const main = page.locator('main')
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Team ${stamp}`)
      const crumbs = main.getByRole('navigation', { name: 'Breadcrumb' })
      await expect(crumbs.getByRole('link', { name: `About ${stamp}` })).toHaveAttribute(
        'href',
        `${prefix}/${stamp}-about`,
      )
      await expect(crumbs.locator('[aria-current="page"]')).toHaveText(`Team ${stamp}`)
      // Its canonical address is the nested one.
      if (!prefix)
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
          'href',
          new RegExp(`/${stamp}-about/${stamp}-team$`),
        )
      // The bare address, or a wrong parent, goes to where the page is.
      for (const wrong of [`/${stamp}-team`, `/somewhere/${stamp}-team`]) {
        await page.goto(`${prefix}${wrong}`)
        await expect(page).toHaveURL(new RegExp(`${prefix}/${stamp}-about/${stamp}-team$`))
      }
    }
    // Structured data names the parent in the trail.
    await page.goto(`/${stamp}-about/${stamp}-team`)
    const graph = (
      await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((nodes) => nodes.map((n) => JSON.parse(n.textContent || '{}')))
    ).flatMap((s: { '@graph'?: unknown[] }) => s['@graph'] ?? [])
    const trail = graph.find((n) => (n as { '@type': string })['@type'] === 'BreadcrumbList') as {
      itemListElement: { name: string }[]
    }
    expect(trail.itemListElement.map((i) => i.name).slice(-2)).toEqual([
      `About ${stamp}`,
      `Team ${stamp}`,
    ])
  } finally {
    await page.request.delete(`/api/pages/${child.id}`, { headers })
    await page.request.delete(`/api/pages/${parent.id}`, { headers })
    await publishWorkspace(page)
  }
})

test('choosing a parent page @mobile', async ({ page }, info) => {
  await login(page)
  await page.goto('/admin/collections/pages/create')
  await expect(page.getByText('Parent page', { exact: true })).toBeVisible()
  await expect(page.getByText('Put this page under another')).toBeAttached()
  await page.screenshot({ path: info.outputPath('parent-page.png'), fullPage: true })
})
