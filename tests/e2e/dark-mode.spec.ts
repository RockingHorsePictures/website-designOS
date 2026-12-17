import { type Browser } from '@playwright/test'
import { expect, test } from '../support/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Dark colours (src/design-system/tokens.ts): when Theme → Colour modes offers them, each
// visitor's device setting chooses, and the header's switch overrides it for that browser, applied
// before the page paints (public/designos/color-mode.js). Light-only sites ignore the device.
const background = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor)
const visit = async (browser: Browser, colorScheme: 'light' | 'dark', width = 1440) => {
  const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 } })
  const page = await context.newPage()
  await page.goto('/')
  return { context, page }
}

test('sites offer dark colours that follow the device, with a remembered switch', async ({
  page,
  browser,
  undo,
}, testInfo) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const original = await (await page.request.get('/api/globals/theme?depth=0')).json()
  undo(async () => {
    await page.request.post('/api/globals/theme', {
      headers,
      data: { colorModes: original.colorModes ?? 'light', dark: original.dark ?? {} },
    })
    await publishWorkspace(page)
  })
  // Theme → Colours: the colour modes and the dark colours, with their own contrast check.
  await page.goto('/admin/globals/theme')
  const section = page.locator('.collapsible__toggle-wrap', {
    has: page.getByText('Dark colours', { exact: true }),
  })
  // A click made before the admin is ready can be replayed once it is, closing the section again:
  // open it only while it is closed, until it stays open, and until the menu opens.
  const box = section.locator('xpath=..')
  await expect(async () => {
    if (/collapsible--collapsed/.test((await box.getAttribute('class')) ?? ''))
      await section.click()
    await page.waitForTimeout(500)
    await expect(box).not.toHaveClass(/collapsible--collapsed/, { timeout: 100 })
    await page.locator('#field-colorModes').click({ timeout: 2000 })
    await expect(page.getByRole('option', { name: /Light and dark/ })).toBeVisible({
      timeout: 2000,
    })
  }).toPass()
  await page.getByRole('option', { name: /Light and dark/ }).click()
  await expect(page.getByRole('heading', { name: 'Contrast check (dark)' })).toBeVisible()
  await expect(page.locator('#field-dark__canvas')).toHaveValue('#121212')
  await page.screenshot({ path: testInfo.outputPath('theme.png'), fullPage: true })
  const saved = await page.request.post('/api/globals/theme', {
    headers,
    data: { colorModes: 'light-dark', dark: { canvas: '#101820' } },
  })
  expect(saved.ok(), await saved.text()).toBe(true)
  await publishWorkspace(page)

  // A device set to dark gets the dark colours; the switch shows it pressed.
  const dark = await visit(browser, 'dark')
  expect(await background(dark.page)).toBe('rgb(16, 24, 32)')
  const toggle = dark.page.getByRole('button', { name: 'Dark mode' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  expect(
    await dark.page.evaluate(() => getComputedStyle(document.documentElement).colorScheme),
  ).toBe('dark')
  await dark.page.screenshot({ path: testInfo.outputPath('dark.png') })
  // Switching to light is remembered, and applied before the page paints.
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  expect(await background(dark.page)).toBe('rgb(255, 255, 255)')
  await dark.page.reload({ waitUntil: 'domcontentloaded' })
  expect(await dark.page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('light')
  expect(await background(dark.page)).toBe('rgb(255, 255, 255)')
  await dark.context.close()

  // A light device gets light colours, and can switch to dark.
  const light = await visit(browser, 'light', 390)
  expect(await background(light.page)).toBe('rgb(255, 255, 255)')
  const lightToggle = light.page.getByRole('button', { name: 'Dark mode' })
  await expect(lightToggle).toHaveAttribute('aria-pressed', 'false')
  await lightToggle.click()
  expect(await background(light.page)).toBe('rgb(16, 24, 32)')
  await light.page.screenshot({ path: testInfo.outputPath('phone-dark.png'), fullPage: true })
  await light.context.close()

  // Light only: the device's dark setting changes nothing, and there is no switch.
  await page.request.post('/api/globals/theme', { headers, data: { colorModes: 'light' } })
  await publishWorkspace(page)
  const lightOnly = await visit(browser, 'dark')
  expect(await background(lightOnly.page)).toBe('rgb(255, 255, 255)')
  await expect(lightOnly.page.getByRole('button', { name: 'Dark mode' })).toHaveCount(0)
  expect(await (await lightOnly.page.request.get('/')).text()).not.toContain('color-mode.js')
  await lightOnly.context.close()
})
