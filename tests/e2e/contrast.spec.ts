import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Theme → Colours: what each colour is for, and a live contrast check
// (src/editor/ContrastCheck.tsx, src/design-system/contrast.ts).
test('theme colours explain their use and check contrast as you change them @mobile', async ({
  page,
}) => {
  await login(page)
  await page.goto('/admin/globals/theme')
  await expect(page.getByText('Text on buttons and other accent-coloured areas.')).toBeVisible()
  const check = page.getByRole('region', { name: 'Contrast check' })
  await expect(check.getByRole('status')).toHaveText('Every pair is readable (WCAG 2.2 AA).')
  const text = page.locator('#field-text')
  const original = await text.inputValue()
  await text.fill('#aaaaaa')
  await expect(check.getByRole('status')).toContainText('too low for some visitors to read')
  const row = check.getByRole('row', { name: /Text on the background/ })
  await expect(row).toContainText('2.3:1')
  await expect(row).toContainText('Too low')
  await text.fill(original)
  await expect(check.getByRole('status')).toHaveText('Every pair is readable (WCAG 2.2 AA).')
})
