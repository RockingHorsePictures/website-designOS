import { expect, test, type Page } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Consent Mode v2 (src/lib/consent.ts, ConsentBanner in src/components/site/SiteChrome.tsx):
// nothing that sets cookies runs until the visitor answers; Accept all and Reject all weigh the
// same; Choose offers a switch per category the site uses; adding a service asks again.
test('the cookie banner asks first, by category, and asks again when a service is added @mobile', async ({
  page,
  browser,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const settings = await (await page.request.get('/api/globals/site-settings?depth=0')).json()
  const save = async (data: Record<string, unknown>) => {
    const saved = await page.request.post('/api/globals/site-settings', { headers, data })
    expect(saved.ok(), await saved.text()).toBe(true)
  }
  try {
    await save({ analytics: { provider: 'ga4', siteId: 'G-CONSENT1' } })
    await publishWorkspace(page)

    const context = await browser.newContext()
    const visitor = await context.newPage()
    const tagRequests: string[] = []
    // Google's script is replaced, so the test never reaches Google.
    await context.route('https://www.googletagmanager.com/**', (route) => {
      tagRequests.push(route.request().url())
      return route.fulfill({ contentType: 'text/javascript', body: 'window.__tag = true' })
    })
    const consentCalls = (p: Page) =>
      p.evaluate(() =>
        ((window as unknown as { dataLayer?: IArguments[] }).dataLayer || [])
          .map((entry) => Array.from(entry))
          .filter((entry) => entry[0] === 'consent'),
      )

    await visitor.goto('/')
    const banner = visitor.getByRole('dialog', { name: 'Cookie choices' })
    await expect(banner).toBeVisible()
    const accept = banner.getByRole('button', { name: 'Accept all' })
    const reject = banner.getByRole('button', { name: 'Reject all' })
    // Equal weight: the same element, styles and size class.
    const look = (b: typeof accept) =>
      b.evaluate((el) => {
        const s = getComputedStyle(el)
        return [el.className, s.fontWeight, s.backgroundColor, s.color, s.borderColor, s.fontSize]
      })
    expect(await look(accept)).toEqual(await look(reject))
    expect(tagRequests).toEqual([])

    // Choose: Necessary is always on; only the categories the site uses are offered.
    await banner.getByRole('button', { name: 'Choose' }).click()
    const necessary = banner.getByRole('checkbox', { name: /^Necessary/ })
    await expect(necessary).toBeChecked()
    await expect(necessary).toBeDisabled()
    const analytics = banner.getByRole('checkbox', { name: /^Analytics/ })
    await expect(analytics).not.toBeChecked()
    await expect(banner.getByRole('checkbox', { name: /^Marketing/ })).toHaveCount(0)
    await analytics.check()
    await banner.getByRole('button', { name: 'Save choices' }).click()
    await expect(banner).toBeHidden()
    await expect.poll(() => tagRequests.length).toBeGreaterThan(0)
    // Consent Mode v2: every signal starts denied, then the visitor's answer is applied.
    await expect
      .poll(async () => {
        const calls = await consentCalls(visitor)
        return [calls[0], calls.at(-1)]
      })
      .toEqual([
        [
          'consent',
          'default',
          {
            analytics_storage: 'denied',
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            wait_for_update: 500,
          },
        ],
        [
          'consent',
          'update',
          {
            analytics_storage: 'granted',
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
          },
        ],
      ])

    // The answer is remembered.
    await visitor.reload()
    await expect(visitor.locator('html')).toHaveAttribute('lang', /.+/)
    await expect.poll(() => visitor.evaluate(() => 'gtag' in window)).toBe(true)
    await expect(banner).toBeHidden()

    // Cookie settings reopens it with the visitor's choices; withdrawing is as easy as giving.
    await visitor.getByRole('button', { name: 'Cookie settings' }).click()
    await expect(banner.getByRole('checkbox', { name: /^Analytics/ })).toBeChecked()
    await visitor.evaluate(() => (document.cookie = '_ga=GA1.1.test; path=/'))
    await banner.getByRole('button', { name: 'Reject all' }).click()
    await expect(banner).toBeHidden()
    await expect
      .poll(async () => (await consentCalls(visitor)).at(-1))
      .toEqual([
        'consent',
        'update',
        {
          analytics_storage: 'denied',
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
        },
      ])
    expect(await visitor.evaluate(() => document.cookie)).not.toContain('_ga=')

    // After Reject all, nothing loads on the next visit.
    tagRequests.length = 0
    await visitor.reload()
    await expect(visitor.getByRole('button', { name: 'Cookie settings' })).toBeVisible()
    await expect(banner).toBeHidden()
    expect(tagRequests).toEqual([])

    // An answer given before this service was added asks again; the old uncategorised answer
    // does too.
    for (const stored of [
      JSON.stringify({ v: 1, items: [], analytics: true, marketing: true, at: '' }),
      null,
    ]) {
      await visitor.evaluate((value) => {
        localStorage.removeItem('designos-consent')
        if (value) localStorage.setItem('designos-consent', value)
        else localStorage.setItem('designos-analytics-consent', 'granted')
      }, stored)
      await visitor.reload()
      await expect(banner).toBeVisible()
      expect(tagRequests).toEqual([])
    }
    await banner.getByRole('button', { name: 'Accept all' }).click()
    expect(
      await visitor.evaluate(() => localStorage.getItem('designos-analytics-consent')),
    ).toBeNull()
    await context.close()
  } finally {
    await save({ analytics: settings.analytics ?? { provider: 'none' } })
    await publishWorkspace(page)
  }
})
