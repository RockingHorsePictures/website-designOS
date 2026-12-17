import { type Page } from '@playwright/test'
import { expect, test } from '../support/test'
import { login } from '../support/auth'

// The composer follows the admin theme (Payload's payload-theme cookie, or the system setting when
// it is Automatic). The preview frame is the site and keeps its own colours (composer.css).
const colours = async (page: Page) => {
  await page.frameLocator('iframe').first().getByText('Theme check').waitFor()
  const frame = page.frames().find((f) => f !== page.mainFrame())!
  return {
    page: await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    panel: await page
      .locator('.composer-drawer-item')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    frame: await frame.evaluate(() => getComputedStyle(document.body).backgroundColor),
  }
}

test('the composer follows the admin theme and the preview keeps the site colours', async ({
  page,
  context,
  undo,
}) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin }
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Theme ${stamp}`,
      slug: `theme-${stamp}`,
      summary: 'Theme check.',
      composition: {
        root: { props: {} },
        content: [
          { type: 'Intro', props: { id: 'a', heading: 'Theme check', body: 'x', style: 'plain' } },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  const light = { page: 'rgb(246, 248, 252)', panel: 'rgb(255, 255, 255)' }
  const dark = { page: 'rgb(15, 17, 21)', panel: 'rgb(24, 26, 31)' }
  undo(async () => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.request.delete(`/api/pages/${id}`, { headers })
  })
  // Chosen in the admin: Dark.
  await context.addCookies([{ name: 'payload-theme', value: 'dark', url: origin }])
  await page.goto(`/editor/${id}`)
  const chosenDark = await colours(page)
  expect(chosenDark).toMatchObject(dark)
  // Chosen: Light, even on a system set to dark.
  await page.emulateMedia({ colorScheme: 'dark' })
  await context.addCookies([{ name: 'payload-theme', value: 'light', url: origin }])
  await page.goto(`/editor/${id}`)
  const chosenLight = await colours(page)
  expect(chosenLight).toMatchObject(light)
  // Automatic: follows the system.
  await context.clearCookies({ name: 'payload-theme' })
  await page.goto(`/editor/${id}`)
  const automatic = await colours(page)
  expect(automatic).toMatchObject(dark)
  // The preview frame never takes the composer's dark colours.
  expect(chosenDark.frame).toBe(chosenLight.frame)
  expect(automatic.frame).toBe(chosenLight.frame)
})
