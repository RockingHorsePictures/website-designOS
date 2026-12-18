import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// The composer has one header bar (src/editor/ComposerHeader.tsx) in place of Puck's: page,
// site state and status, then the panel toggles, undo, redo and Save.
test('one header bar with panels, undo, redo and save @mobile', async ({ page }, info) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Header ${stamp}`,
      slug: `header-${info.project.name}-${stamp}`,
      summary: 'Header check.',
      composition: {
        root: { props: {} },
        content: [
          { type: 'Intro', props: { id: 'a', heading: 'Hello', body: 'x', style: 'plain' } },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/editor/${id}`)
    await expect(
      page.getByRole('heading', { name: `Page composer: Header ${stamp}` }),
    ).toBeVisible()
    await expect(page.locator('header')).toHaveCount(1)
    await expect(page.locator('[class*="PuckHeader"]')).toHaveCount(0)
    const bar = page.locator('header.composer-bar')
    await expect(bar.getByRole('link', { name: /Page settings/ })).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
    const undo = bar.getByRole('button', { name: 'Undo' })
    const redo = bar.getByRole('button', { name: 'Redo' })
    await expect(undo).toBeDisabled()

    const panels = bar.getByRole('button', { name: 'Sections and outline panel' })
    if (info.project.name === 'mobile') {
      // Phones switch panels from Puck's bottom bar.
      await expect(panels).toBeHidden()
      // The idle hint gives way to the page on phones; real messages still show.
      await expect(page.getByTestId('composer-status')).toBeHidden()
      return
    }
    await expect(panels).toHaveAttribute('aria-pressed', 'true')
    const drawer = page.locator('.composer-drawer-item', { hasText: 'Introduction' })
    await expect(drawer).toBeVisible()
    await panels.click()
    await expect(panels).toHaveAttribute('aria-pressed', 'false')
    await expect(drawer).toBeHidden()
    await panels.click()
    await expect(drawer).toBeVisible()

    // Undo and redo an edit.
    const preview = page.frameLocator('iframe').first()
    await preview.getByText('Hello').click()
    const heading = page.getByRole('textbox', { name: 'Heading' })
    await heading.fill('Changed')
    await heading.blur()
    await expect(preview.getByText('Changed')).toBeVisible()
    await expect(undo).toBeEnabled()
    await undo.click()
    await expect(preview.getByText('Hello')).toBeVisible()
    await expect(redo).toBeEnabled()
    await redo.click()
    await expect(preview.getByText('Changed')).toBeVisible()
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
