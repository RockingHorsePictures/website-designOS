import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Script slots (Site Settings → Scripts, src/lib/site-scripts.ts): administrators add scripts
// from allowed hosts; each runs site-wide or on chosen pages, after the visitor allows its kind
// (Necessary ones straight away), with the request's nonce on pages that have one.
test('scripts run from allowed hosts, where chosen, after consent', async ({ page, browser }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const settings = await (await page.request.get('/api/globals/site-settings?depth=0')).json()
  const save = async (data: Record<string, unknown>) => {
    const saved = await page.request.post('/api/globals/site-settings', { headers, data })
    expect(saved.ok(), await saved.text()).toBe(true)
  }
  const host = 'https://widgets.example.test'
  const stamp = Date.now()
  const slug = `booking-${stamp}`
  let pageID: number | undefined
  try {
    const created = await page.request.post('/api/pages', {
      headers,
      data: {
        title: 'Booking',
        slug,
        summary: 'Script slot check.',
        _status: 'published',
        composition: { root: { props: {} }, content: [] },
      },
    })
    expect(created.ok(), await created.text()).toBe(true)
    pageID = (await created.json()).doc.id
    // Not on the allowlist: refused.
    const refused = await page.request.post('/api/globals/site-settings', {
      headers,
      data: {
        scriptHosts: [{ origin: host }],
        scripts: [{ label: 'Bad', src: 'https://elsewhere.example.test/x.js' }],
      },
    })
    expect(refused.ok()).toBe(false)
    await save({
      scriptHosts: [{ origin: host }],
      scripts: [
        { label: 'Chat', src: `${host}/chat.js`, category: 'marketing' },
        { label: 'Booking', src: `${host}/book.js`, category: 'necessary', pages: [pageID] },
      ],
    })
    await publishWorkspace(page)

    const context = await browser.newContext()
    const loaded: string[] = []
    await context.route(`${host}/**`, (route) => {
      const name = new URL(route.request().url()).pathname.slice(1)
      loaded.push(name)
      return route.fulfill({
        contentType: 'text/javascript',
        body: `window.__${name.replace('.js', '')} = true`,
      })
    })
    const visitor = await context.newPage()
    await visitor.goto('/')
    const banner = visitor.getByRole('dialog', { name: 'Cookie choices' })
    await expect(banner).toBeVisible()
    // Live pages may load from the allowed host.
    await expect(visitor.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      'content',
      new RegExp(`script-src 'self' ${host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
    )
    // The booking script runs only on its page, and before any answer (Necessary).
    await visitor.goto(`/${slug}`)
    await expect.poll(() => visitor.evaluate(() => '__book' in window)).toBe(true)
    expect(loaded).toEqual(['book.js'])
    // Marketing waits for consent.
    await banner.getByRole('button', { name: 'Choose' }).click()
    await expect(banner.getByRole('checkbox', { name: /^Marketing/ })).toBeVisible()
    await expect(banner.getByRole('checkbox', { name: /^Analytics/ })).toHaveCount(0)
    await banner.getByRole('button', { name: 'Accept all' }).click()
    await expect.poll(() => visitor.evaluate(() => '__chat' in window)).toBe(true)
    // Withdrawing reloads the page without it.
    await visitor.getByRole('button', { name: 'Cookie settings' }).click()
    const reloaded = visitor.waitForEvent('load')
    await banner.getByRole('button', { name: 'Reject all' }).click()
    await reloaded
    await expect.poll(() => visitor.evaluate(() => '__book' in window)).toBe(true)
    expect(await visitor.evaluate(() => '__chat' in window)).toBe(false)
    await context.close()

    // Preview pages rendered per request give the scripts this request's nonce.
    await page.goto(`/preview/${slug}`)
    await expect
      .poll(() =>
        page.evaluate(
          (src) => document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)?.nonce ?? '',
          `${host}/book.js`,
        ),
      )
      .not.toBe('')
  } finally {
    await save({ scriptHosts: settings.scriptHosts ?? [], scripts: settings.scripts ?? [] })
    if (pageID) await page.request.delete(`/api/pages/${pageID}`, { headers })
    await publishWorkspace(page)
  }
})

test('Site Settings → Scripts is for administrators @mobile', async ({ page }) => {
  await login(page)
  await page.goto('/admin/globals/site-settings')
  const toggle = page
    .locator('.collapsible__toggle-wrap', { has: page.getByText('Scripts', { exact: true }) })
    .locator('.collapsible__toggle')
  const add = page.getByRole('button', { name: 'Add Host' })
  const origin = page.locator('input[name="scriptHosts.0.origin"]')
  // Open the section and add a host; a click before the admin has hydrated can be undone, so
  // try again.
  await expect(async () => {
    if (!(await add.isVisible())) await toggle.click()
    if (!(await origin.isVisible())) await add.click({ timeout: 2000 })
    await expect(origin).toBeVisible({ timeout: 2000 })
  }).toPass()
  await origin.fill('https://widget.example.com/path')
  await page.getByRole('button', { name: 'Add Script' }).click()
  await page.locator('input[name="scripts.0.label"]').fill('Chat')
  await page.locator('input[name="scripts.0.src"]').fill('https://elsewhere.example.com/chat.js')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  // Payload shows field errors as tooltips (on phones, when the field has focus).
  await expect(page.getByText(/Use https:\/\/host, with no path/)).toBeAttached()
  await expect(
    page.getByText(/Add https:\/\/elsewhere\.example\.com to the allowed hosts/),
  ).toBeAttached()
  await page
    .locator('.collapsible', { has: page.getByText('Scripts', { exact: true }) })
    .last()
    .screenshot({ path: test.info().outputPath('scripts.png') })
})
