import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Site search (src/lib/search-index.ts): releases carry an index made when they are saved;
// searches match stems, the start of longer words and typos, and results show the words around
// the match. The signed-in workspace searches its drafts.
const block = { format: '', indent: 0, version: 1, direction: 'ltr' as const }
const body = (value: string) => ({
  root: {
    ...block,
    type: 'root',
    children: [
      {
        ...block,
        type: 'paragraph',
        textFormat: 0,
        children: [
          {
            type: 'text',
            text: value,
            format: 0,
            detail: 0,
            mode: 'normal',
            style: '',
            version: 1,
          },
        ],
      },
    ],
  },
})

test('search finds stems, prefixes and typos, with marked snippets', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `find${Date.now()}`
  const create = async (data: Record<string, unknown>) => {
    const response = await page.request.post('/api/posts', { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc as { id: number }
  }
  const ids: number[] = []
  try {
    ids.push(
      (
        await create({
          title: `Workshop ${stamp}`,
          slug: `${stamp}-workshop`,
          summary: 'What we do.',
          body: body(
            'Our small team restores vintage harpsichords for concert halls and private collectors across the region every year.',
          ),
        })
      ).id,
    )
    await publishWorkspace(page)
    // Saved after the release: only the workspace has it.
    ids.push(
      (
        await create({
          title: `Draft ${stamp}`,
          slug: `${stamp}-draft`,
          summary: 'Not released yet.',
          body: body('More harpsichords.'),
        })
      ).id,
    )
    const results = page.locator('.search-results')
    for (const prefix of ['', '/preview']) {
      for (const query of ['harpsichord', 'harpsicords', 'harpsi', 'restoring harpsichords']) {
        await page.goto(`${prefix}/search?q=${encodeURIComponent(`${stamp} ${query}`)}`)
        await expect(results.getByRole('link', { name: `Workshop ${stamp}` })).toHaveAttribute(
          'href',
          `${prefix}/blog/${stamp}-workshop`,
        )
        await expect(results.getByRole('link', { name: `Draft ${stamp}` })).toHaveCount(0)
      }
      // The last query: both words are marked in their own forms.
      await expect(results.locator('.search-snippet mark')).toHaveText(['restores', 'harpsichords'])
      await expect(results.locator('.search-snippet')).toContainText('restores vintage')
      await page.goto(`${prefix}/search?q=${encodeURIComponent(`${stamp} zeppelin`)}`)
      await expect(page.getByRole('status')).toContainText('zeppelin')
      await expect(results.locator('li')).toHaveCount(0)
    }
    await page.goto(`/workspace-preview/search?q=${encodeURIComponent(`${stamp} harpsichords`)}`)
    await expect(results.getByRole('link', { name: `Draft ${stamp}` })).toBeVisible()
    await expect(results.getByRole('link', { name: `Workshop ${stamp}` })).toBeVisible()
  } finally {
    for (const id of ids) await page.request.delete(`/api/posts/${id}`, { headers })
    await publishWorkspace(page)
  }
})

test('search results on a phone @mobile', async ({ page }, testInfo) => {
  await login(page)
  await publishWorkspace(page)
  await page.goto('/search?q=demo+post')
  await expect(page.locator('.search-results li').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('search.png'), fullPage: true })
})
