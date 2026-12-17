import { expect, test } from '@playwright/test'
import pg from 'pg'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Release history on Overview: any saved version can become the Preview again or go back on Live
// (a rollback); Save to Preview names and links every record that needs fixing.
test('an earlier version can be made the Preview or restored to Live @mobile', async ({
  page,
  request,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const state = async () =>
    (await (await page.request.get('/api/publication')).json()) as {
      preview: number
      live: number
    }
  await publishWorkspace(page)
  const before = (await state()).live
  const slug = `history-${Date.now()}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: { title: `History ${slug}`, slug, summary: 'Release history check.' },
  })
  const id: number = (await created.json()).doc.id
  try {
    await publishWorkspace(page)
    const after = (await state()).live
    expect(after).toBeGreaterThan(before)
    expect((await request.get(`/${slug}`)).status()).toBe(200)

    await page.goto('/admin')
    const history = page.getByRole('region', { name: 'Release history' })
    const newer = history.getByRole('listitem', { name: `Version ${after}`, exact: true })
    const older = history.getByRole('listitem', { name: `Version ${before}`, exact: true })
    await expect(newer).toContainText('Live')
    await expect(newer).toContainText('Preview')
    await expect(newer).toContainText(`by ${process.env.SEED_EMAIL}`)
    await expect(newer.getByRole('button', { name: /Restore Live/ })).toHaveCount(0)

    // Roll Live back: the new page leaves the live site; the newer version stays in history.
    await older.getByRole('button', { name: `Restore Live to v${before}` }).click()
    await older.getByRole('button', { name: 'Restore Live', exact: true }).click()
    await expect(history.getByRole('status')).toContainText(`Live is back to version ${before}`)
    await expect(older).toContainText('Live')
    expect((await state()).live).toBe(before)
    expect((await request.get(`/${slug}`)).status()).toBe(404)
    await expect(page.getByRole('region', { name: 'Site status' })).toContainText(`Live v${before}`)

    // Make the older version the Preview, then the newer one again, and restore Live to it.
    await older.getByRole('button', { name: 'Make this the Preview' }).click()
    await expect(history.getByRole('status')).toContainText(`Version ${before} is now the Preview`)
    expect((await page.request.get(`/preview/${slug}`)).status()).toBe(404)
    await newer.getByRole('button', { name: 'Make this the Preview' }).click()
    await expect(history.getByRole('status')).toContainText(`Version ${after} is now the Preview`)
    expect((await page.request.get(`/preview/${slug}`)).status()).toBe(200)
    await newer.getByRole('button', { name: `Restore Live to v${after}` }).click()
    await newer.getByRole('button', { name: 'Restore Live', exact: true }).click()
    await expect(history.getByRole('status')).toContainText(`Live is back to version ${after}`)
    expect((await request.get(`/${slug}`)).status()).toBe(200)

    // Every step is in the audit log.
    const log = await (
      await page.request.get('/api/audit-log?sort=-createdAt&limit=5&depth=0')
    ).json()
    expect(log.docs.map((d: { summary: string }) => d.summary)).toEqual(
      expect.arrayContaining([
        `Restored Live to release #${after} (was #${before})`,
        `Made release #${after} the site Preview (was #${before})`,
      ]),
    )
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})

test('Save to Preview names and links every record that needs fixing', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const ids: number[] = []
  for (const n of [1, 2]) {
    const created = await page.request.post('/api/pages', {
      headers,
      data: { title: `Broken ${n} ${stamp}`, slug: `broken-${n}-${stamp}`, summary: 'Broken.' },
    })
    ids.push((await created.json()).doc.id)
  }
  // A composition that no longer matches the section rules, as an old import would leave.
  const broken = { root: { props: {} }, content: [{ type: 'Carousel', props: { id: 'x' } }] }
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    for (const id of ids)
      await db.query(
        `UPDATE _pages_v_locales SET version_composition = $1
          WHERE _parent_id IN (SELECT id FROM _pages_v WHERE parent_id = $2)`,
        [broken, id],
      )
    await page.goto('/admin/collections/pages')
    const bar = page.getByRole('region', { name: 'Site status' })
    await bar.getByRole('button', { name: 'Save to Preview', exact: true }).click()
    await expect(bar.getByRole('status')).toHaveText('Fix these 2 before Save to Preview:')
    const problems = bar.getByRole('list', { name: 'Fix before Save to Preview' })
    for (const [i, id] of ids.entries())
      await expect(
        problems.getByRole('link', { name: `Broken ${i + 1} ${stamp}` }),
      ).toHaveAttribute('href', `/admin/collections/pages/${id}`)
    await expect(problems).toContainText('A section is unknown or its configuration is invalid.')
  } finally {
    await db.end()
    for (const id of ids) await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
