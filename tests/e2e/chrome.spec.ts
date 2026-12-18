import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// The default header (src/components/site/SiteFrame.tsx): the main menu marks where the visitor
// is, and folds behind a Menu button on phones (ResponsiveMenu), which works by keyboard and
// leaves every link shown when JavaScript is off.
test('the header marks the current page and folds its menu on phones @mobile', async ({
  page,
  browser,
}, testInfo) => {
  // Where the visitor is: the link to this page, and the item above a page inside it.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/services')
  const menu = page.getByRole('navigation', { name: 'Main navigation' })
  const services = menu.getByRole('link', { name: 'Services', exact: true })
  await expect(services).toHaveAttribute('aria-current', 'page')
  await expect(menu.getByRole('link', { name: 'Home', exact: true })).not.toHaveAttribute(
    'aria-current',
  )
  // Wide screens: no button, the menu is simply there.
  await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden()
  await page.getByRole('link', { name: 'Demo service 1', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo service 1')
  await expect(services).not.toHaveAttribute('aria-current')
  await expect(services).toHaveClass('is-section')
  await expect(page.locator('.site-menu > li.is-active')).toHaveText('Services')

  // Phones: folded behind the Menu button.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const toggle = page.getByRole('button', { name: 'Menu' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(menu).toBeHidden()
  await page.screenshot({ path: testInfo.outputPath('phone-closed.png') })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(menu).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('phone-open.png') })
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
      .violations,
  ).toEqual([])
  // Escape closes it and returns to the button.
  await menu.getByRole('link', { name: 'Team', exact: true }).focus()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(toggle).toBeFocused()
  // Following a link closes it on the next page.
  await toggle.click()
  await menu.getByRole('link', { name: 'Team', exact: true }).click()
  await expect(page).toHaveURL(/\/team$/)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(menu).toBeHidden()

  // Folded from the first paint, before the page's scripts have run: the page doesn't shift
  // when they do. (Its scripts are held back here, so React never takes over.)
  const early = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const before = await early.newPage()
  await before.route(/\/_next\/static\/chunks\/.*\.js$/, (route) => route.abort())
  await before.goto('/')
  await expect(before.getByRole('button', { name: 'Menu' })).toBeVisible()
  await expect(before.locator('.responsive-menu__panel')).toBeHidden()
  await early.close()

  // Without JavaScript every link is shown and there is no button to press.
  const noScript = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  })
  const plain = await noScript.newPage()
  await plain.goto('/')
  await expect(plain.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await expect(plain.getByRole('button', { name: 'Menu' })).toBeHidden()
  await noScript.close()
})
