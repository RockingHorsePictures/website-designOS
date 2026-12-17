import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// The composer marks a translation that is behind the main language: English changed after the
// translation was last saved (src/cms/fields/language-edits.ts, src/lib/locales.ts isBehind).
test('the composer shows when a translation is behind English', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const settings = await (await page.request.get('/api/globals/site-settings?depth=0')).json()
  const setLanguages = async (languages: unknown) =>
    expect(
      (
        await page.request.post('/api/globals/site-settings', { headers, data: { languages } })
      ).ok(),
    ).toBe(true)
  const stamp = Date.now()
  const composition = (heading: string) => ({
    root: { props: {} },
    content: [{ type: 'Intro', props: { id: 'a', heading, body: 'x', style: 'plain' } }],
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Translated ${stamp}`,
      slug: `translated-${stamp}`,
      summary: 'Translation check.',
      composition: composition('Hello'),
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  const update = async (locale: string, data: Record<string, unknown>) => {
    const res = await page.request.patch(`/api/pages/${id}?locale=${locale}&draft=true`, {
      headers,
      data,
    })
    expect(res.ok(), await res.text()).toBe(true)
  }
  await setLanguages(['fr'])
  try {
    await update('fr', { title: `Traduit ${stamp}`, composition: composition('Bonjour') })
    await page.goto(`/editor/${id}`)
    const french = page
      .getByRole('navigation', { name: 'Edit language' })
      .getByRole('link', { name: /^FR/ })
    await expect(french).toHaveAccessibleName('FR')

    // English moves on: French is now behind.
    await update('en', { title: `Translated again ${stamp}` })
    await page.goto(`/editor/${id}`)
    await expect(french).toHaveAccessibleName('FR (behind English)')
    await expect(page.getByText('Behind English', { exact: true })).toHaveCount(0)

    // Editing French shows it, and saving the translation catches it up.
    await french.click()
    await expect(page).toHaveURL(/locale=fr/)
    await expect(page.getByText('Behind English', { exact: true })).toBeVisible()
    await page.frameLocator('iframe').first().getByText('Bonjour').click()
    const heading = page.getByRole('textbox', { name: 'Heading' })
    await heading.fill('Bonjour encore')
    await heading.blur()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    await expect(page.getByText('Behind English', { exact: true })).toHaveCount(0)
    await expect(french).toHaveAccessibleName('FR')

    // A save that changes nothing translated does not move a language on.
    const before = (await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json())
      .languageEdits
    await update('en', { slug: `translated-moved-${stamp}` })
    const after = (await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json())
      .languageEdits
    expect(after).toEqual(before)
  } finally {
    await setLanguages(settings.languages ?? [])
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
