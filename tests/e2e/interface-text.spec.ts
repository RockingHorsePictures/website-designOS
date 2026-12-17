import { test, expect } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'
import { readFileSync } from 'node:fs'

// Design OS's built-in phrases in one language (Playwright cannot import JSON modules).
const interfaceText = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(`src/lib/interface-text/translations/${code}.json`, 'utf8'))

// Visitors read the fixed interface phrases in the page's language: Design OS's built-in
// translation, or the site's own wording from Site Settings → Interface text
// (src/lib/interface-text). Addresses, canonicals and the password form keep the language.
test('a French page reads in French, with the site’s own wording where it has some', async ({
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
  const fr = interfaceText('fr')
  const own = 'Chercher chez nous'
  const stamp = Date.now()
  const slug = `interface-${stamp}`
  const secret = `interface-secret-${stamp}`
  const ids: number[] = []
  try {
    // A replacement must keep the phrase's {…} slots.
    const refused = await page.request.post('/api/globals/site-settings', {
      headers,
      data: { interfaceText: { fr: { pageOf: 'Page {page}' } } },
    })
    expect(refused.ok()).toBe(false)
    await save({ languages: ['fr'], interfaceText: { fr: { search: own } } })
    for (const data of [
      {
        title: 'Interface check',
        slug,
        composition: {
          root: { props: {} },
          content: [
            {
              type: 'Contact',
              props: {
                id: 'c',
                heading: 'Contact',
                body: '',
                showDetails: false,
                submitLabel: '',
                successMessage: '',
                form: true,
              },
            },
          ],
        },
      },
      {
        title: 'Interface secret',
        slug: secret,
        visibility: 'password',
        pagePassword: 'correct horse battery',
        composition: { root: { props: {} }, content: [] },
      },
    ]) {
      const created = await page.request.post('/api/pages', {
        headers,
        data: { summary: 'Interface text check.', _status: 'published', ...data },
      })
      expect(created.ok(), await created.text()).toBe(true)
      ids.push((await created.json()).doc.id)
    }
    await publishWorkspace(page)

    const visitor = await (await browser.newContext()).newPage()
    await visitor.goto(`/fr/${slug}`)
    await expect(visitor.locator('html')).toHaveAttribute('lang', 'fr')
    await expect(visitor.locator('a.skip')).toHaveText(fr.skipToContent)
    await expect(visitor.getByRole('navigation', { name: fr.mainNavigation })).toBeAttached()
    await expect(visitor.getByRole('navigation', { name: fr.breadcrumb })).toContainText(fr.home)
    // The contact form: labels, button and the browser-side phrases.
    const form = visitor.locator('form.site-form')
    await expect(form.getByLabel(fr.name)).toBeVisible()
    await expect(form.getByLabel(fr.email)).toBeVisible()
    await expect(form.getByRole('button', { name: fr.send })).toBeVisible()
    // The server answers in French too.
    const answer = await visitor.request.post('/api/forms/contact', {
      headers: { ...headers, Accept: 'application/json' },
      multipart: { name: '', email: 'nope', message: 'x', locale: 'fr', started: '1' },
    })
    expect((await answer.json()).error).toContain(fr.fieldEmail.replace('{field}', fr.email))

    // Search uses the site's own wording where it has one, the built-in phrase elsewhere.
    await visitor.goto('/fr/search?q=zzzz-nothing')
    await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(own)
    await expect(visitor.getByLabel(fr.searchThisSite)).toBeVisible()
    await expect(visitor.getByRole('status')).toHaveText(
      fr.noResults.replace('{query}', 'zzzz-nothing'),
    )

    // Listings: localised name, canonical and language alternates.
    await visitor.goto('/fr/services')
    await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(fr.services)
    const origin = new URL(visitor.url()).origin
    await expect(visitor.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${origin}/fr/services`,
    )
    await expect(visitor.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute(
      'href',
      `${origin}/services`,
    )
    const crumbs = JSON.parse(
      (await visitor.locator('script[type="application/ld+json"]').last().textContent()) || '{}',
    )['@graph'].find((n: { '@type': string }) => n['@type'] === 'BreadcrumbList')
    expect(crumbs.itemListElement.map((i: { item: string }) => i.item)).toEqual([
      `${origin}/fr`,
      `${origin}/fr/services`,
    ])

    // A password page keeps the language, even when the browser sends no Referer.
    await visitor.goto(`/fr/${secret}`)
    await expect(visitor.getByText(fr.protectedPage)).toBeVisible()
    await expect(visitor.locator('input[name="back"]')).toHaveValue(`/fr/${secret}`)
    const sent = await visitor.request.post('/api/page-access', {
      headers,
      maxRedirects: 0,
      form: { id: String(ids[1]), back: `/fr/${secret}`, password: 'correct horse battery' },
    })
    expect(sent.status()).toBe(303)
    expect(new URL(sent.headers().location).pathname).toBe(`/fr/${secret}`)
    await visitor.context().close()
  } finally {
    for (const id of ids) await page.request.delete(`/api/pages/${id}`, { headers })
    await save({
      languages: settings.languages ?? [],
      interfaceText: settings.interfaceText ?? null,
    })
    await publishWorkspace(page)
  }
})

test('Site Settings shows each phrase with its built-in text and checks replacements @mobile', async ({
  page,
}) => {
  await login(page)
  await page.goto('/admin/globals/site-settings')
  const editor = page.locator('.dos-interface-text')
  const language = editor.getByRole('combobox', { name: 'Language' })
  const toggle = page
    .locator('.collapsible__toggle-wrap', {
      has: page.getByText('Interface text', { exact: true }),
    })
    .locator('.collapsible__toggle')
  // Open the section and choose German; a click before the admin has hydrated can be undone (the
  // section closes again), so try again until German stays chosen.
  await expect(async () => {
    if (!(await language.isVisible())) await toggle.click()
    await language.selectOption('de', { timeout: 2000 })
    await expect(language).toHaveValue('de', { timeout: 1000 })
  }).toPass()
  const de = interfaceText('de')
  await expect(editor.getByLabel('Search this site')).toHaveAttribute(
    'placeholder',
    de.searchThisSite,
  )
  const pageOf = editor.getByLabel('Page {page} of {pages}')
  await pageOf.fill('Seite {page}')
  await expect(editor.getByText(/Keep \{page\} and \{pages\}/)).toBeVisible()
  await pageOf.fill('')
  await expect(editor.getByText(/Keep \{page\} and \{pages\}/)).toHaveCount(0)
  await expect(editor.getByLabel(/fluent speaker has reviewed/)).not.toBeChecked()
  await editor.screenshot({ path: test.info().outputPath('interface-text.png') })
})
