import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// The command palette (src/editor/CommandPalette.tsx): Ctrl+K opens it anywhere in the admin;
// it jumps to screens, starts a new page, and finds content inside page sections.
test('Ctrl+K goes to a screen, finds content in page sections and starts a new page', async ({
  page,
}) => {
  await login(page)
  await page.goto('/admin/collections/posts')
  const palette = page.getByRole('dialog', { name: 'Search and go to' })
  const box = palette.getByRole('combobox', { name: 'Search and go to' })
  // The shortcut works once the admin has loaded; until then a press does nothing, so press again
  // (only while the palette is closed: the shortcut also closes it).
  const open = () =>
    expect(async () => {
      if (!(await palette.isVisible())) await page.keyboard.press('Control+k')
      await expect(box).toBeFocused({ timeout: 1000 })
    }).toPass()

  await open()
  await box.fill('theme')
  await expect(palette.getByRole('option').first()).toHaveText('Theme')
  await box.press('Enter')
  await expect(page).toHaveURL(/\/admin\/globals\/theme$/)
  await expect(palette).toBeHidden()

  // Text inside a section of the home page.
  await open()
  await box.fill('structured case-study')
  const hit = palette.getByRole('option', { name: /Page · .*Structured case-study/ })
  await expect(hit).toBeVisible()
  await expect(palette.getByRole('status')).toHaveText(/\d+ results?/)
  await hit.click()
  await expect(page).toHaveURL(/\/admin\/collections\/pages\/\d+$/)

  // Escape closes without going anywhere; the header button opens it too.
  await page.locator('.dos-palette-button--header').click()
  await box.fill('enquiries')
  await box.press('Escape')
  await expect(palette).toBeHidden()
  await expect(page).toHaveURL(/\/admin\/collections\/pages\/\d+$/)

  await open()
  await box.fill('new page')
  await expect(palette.getByRole('option', { selected: true })).toHaveText('New page')
  await box.press('Enter')
  await expect(page.getByRole('heading', { name: 'New page' })).toBeVisible()
  await expect(page).toHaveURL(/\/admin$/)
})

test('the menu opens the palette on a phone @mobile', async ({ page }) => {
  test.skip(
    test.info().project.name !== 'mobile',
    'Phones only: wider screens have the header button.',
  )
  await login(page)
  await page.goto('/admin')
  await page.locator('.app-header__mobile-nav-toggler').click()
  await page.getByRole('button', { name: 'Search and go to…' }).click()
  const palette = page.getByRole('dialog', { name: 'Search and go to' })
  await palette.getByRole('combobox').fill('pages')
  await palette.getByRole('option', { name: 'Pages', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/collections\/pages(\?|$)/)
})
