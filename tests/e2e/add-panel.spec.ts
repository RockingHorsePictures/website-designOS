import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// The add panel shows each section's outline, name and purpose, and sections still drag onto the
// page (src/editor/SectionThumbnail.tsx).
test('the add panel describes sections and they drag onto the page', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Add panel ${stamp}`,
      slug: `add-panel-${stamp}`,
      summary: 'Add panel check.',
      composition: {
        root: { props: {} },
        content: [
          { type: 'Intro', props: { id: 'one', heading: 'First', body: 'Text', style: 'plain' } },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/editor/${id}`)
    const item = page.locator('.composer-drawer-item', { hasText: 'Questions and answers' })
    await expect(item).toContainText('Visible questions and answers')
    await expect(item.locator('svg.composer-thumb')).toBeVisible()

    // Drag it below the first section.
    const preview = page.frameLocator('iframe').first()
    await expect(preview.getByText('First')).toBeVisible()
    const from = (await item.boundingBox())!
    const frame = (await page.locator('iframe').first().boundingBox())!
    const target = (await preview.getByText('First').boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    const to = { x: frame.x + frame.width / 2, y: target.y + target.height + 30 }
    for (let step = 1; step <= 12; step++)
      await page.mouse.move(
        from.x + ((to.x - from.x) * step) / 12,
        from.y + ((to.y - from.y) * step) / 12,
      )
    await page.mouse.up()
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()
    expect(stored.composition.content.map((s: { type: string }) => s.type)).toEqual([
      'Intro',
      'FAQ',
    ])
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
