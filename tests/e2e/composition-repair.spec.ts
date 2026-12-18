import { expect, test } from '@playwright/test'
import pg from 'pg'
import { login } from '../support/auth'

// A stored composition that no longer matches the section rules (after an update, an import or
// a restored version) opens a repair screen, never an empty composer whose Save would wipe the
// page. The test breaks the stored sections directly, as an old version or import would.
test('an invalid composition is repaired section by section, never opened empty', async ({
  page,
}) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const stamp = Date.now()
  const intro = (id: string, heading: string, extra: Record<string, unknown> = {}) => ({
    type: 'Intro',
    props: { id, heading, body: '', style: 'plain', ...extra },
  })
  const created = await page.request.post('/api/pages', {
    headers: { Origin: origin },
    data: {
      title: `Repair ${stamp}`,
      slug: `repair-${stamp}`,
      summary: 'Repair test.',
      composition: {
        root: { props: {} },
        content: [intro('keep', 'Kept section'), intro('fix', 'Fixable section')],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const { doc } = await created.json()

  const broken = {
    root: { props: {} },
    content: [
      intro('keep', 'Kept section'),
      intro('fix', 'Fixable section', { style: 'neon' }),
      { type: 'Carousel', props: { id: 'gone', heading: 'Unknown section' } },
    ],
  }
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    await db.query(`UPDATE pages_locales SET composition = $1 WHERE _parent_id = $2`, [
      broken,
      doc.id,
    ])
    await db.query(
      `UPDATE _pages_v_locales SET version_composition = $1
        WHERE _parent_id IN (SELECT id FROM _pages_v WHERE parent_id = $2)`,
      [broken, doc.id],
    )

    // The record screen says so, and the composer shows the repair screen instead.
    await page.goto(`/admin/collections/pages/${doc.id}`)
    await expect(page.getByText('2 sections need repair')).toBeVisible()
    await page.goto(`/editor/${doc.id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `“Repair ${stamp}” needs a repair before it can be edited`,
    )
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toHaveCount(0)
    const fixable = page.getByRole('region', { name: /Section 2 of 3: .*“Fixable section”/ })
    const unknown = page.getByRole('region', { name: 'Section 3 of 3: Carousel “Unknown section”' })
    await expect(fixable).toContainText('style:')
    await expect(unknown).toContainText('Unknown section type “Carousel”.')
    await expect(unknown.getByRole('button', { name: 'Repair' })).toHaveCount(0)
    await expect(page.getByText('2 left to repair or remove before you can save.')).toBeVisible()

    await fixable.getByRole('button', { name: 'Repair' }).click()
    await page
      .getByRole('region', { name: /Section 3 of 3: Carousel/ })
      .getByRole('button', { name: 'Remove this section' })
      .click()
    await expect(page.getByRole('region', { name: 'Your changes' })).toContainText(
      'Removed Section 3 of 3: Carousel',
    )
    await page.getByRole('button', { name: 'Save and open the composer' }).click()

    // Saved as a draft; the composer opens with both sections, the kept one untouched.
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toBeVisible()
    const saved = await (await page.request.get(`/api/pages/${doc.id}?draft=true&depth=0`)).json()
    expect(saved.composition.content).toEqual([
      intro('keep', 'Kept section'),
      intro('fix', 'Fixable section'),
    ])
  } finally {
    await db.end()
    await page.request.delete(`/api/pages/${doc.id}`, { headers: { Origin: origin } })
  }
})
