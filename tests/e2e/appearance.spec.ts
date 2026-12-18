import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Appearance options every section has (src/lib/appearance.ts): a background tone that keeps the
// theme's contrast pairs, spacing, and which screens show it. Chosen in the composer from lists
// in code; rendered as classes.
test('sections take a tone, spacing and screens from the composer', async ({
  page,
  browser,
}, testInfo) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const intro = (id: string, heading: string, appearance?: Record<string, string>) => ({
    type: 'Intro',
    props: {
      id,
      heading,
      body: 'A short paragraph.',
      style: 'plain',
      anchor: id,
      ...(appearance ? { appearance } : {}),
    },
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Appearance ${stamp}`,
      slug: `appearance-${stamp}`,
      summary: 'Appearance check.',
      composition: {
        root: { props: {} },
        content: [
          intro('toned', 'Toned', { tone: 'contrast' }),
          intro('phones', 'Phones only', { show: 'small' }),
          intro('larger', 'Larger screens only', { show: 'large' }),
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/editor/${id}`)
    const preview = page.frameLocator('iframe').first()
    // Both screen-limited sections stay visible to edit, marked.
    await expect(preview.locator('#phones')).toHaveClass(/editing-show-small/)
    await expect(preview.locator('#larger')).toBeVisible()
    await preview.getByRole('heading', { name: 'Toned' }).click()
    const background = page.getByRole('combobox', { name: 'Background' })
    // Puck keeps each option's value JSON-encoded in the page.
    await expect(background).toHaveValue(/"contrast"/)
    await page.getByRole('combobox', { name: 'Spacing' }).selectOption({ label: 'Spacious' })
    await expect(page.getByRole('combobox', { name: 'Show on' })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('composer.png') })
    await expect(preview.locator('#toned')).toHaveClass(/spacing-spacious/)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()
    expect(stored.composition.content[0].props.appearance).toEqual({
      tone: 'contrast',
      spacing: 'spacious',
    })

    await publishWorkspace(page)
    for (const [width, shown, hidden] of [
      [1440, '#larger', '#phones'],
      [390, '#phones', '#larger'],
    ] as const) {
      const visitor = await browser.newPage({ viewport: { width, height: 900 } })
      await visitor.goto(`/appearance-${stamp}`)
      await expect(visitor.locator(shown)).toBeVisible()
      await expect(visitor.locator(hidden)).toBeHidden()
      const toned = visitor.locator('#toned')
      await expect(toned).toHaveClass('section-anchor tone-contrast spacing-spacious')
      // Inverted: the theme's text colour is the background, and the heading takes the page
      // background colour.
      const colours = await toned.evaluate((el) => {
        const root = getComputedStyle(document.body)
        return {
          background: getComputedStyle(el).backgroundColor,
          heading: getComputedStyle(el.querySelector('h2')!).color,
          text: root.color,
          page: getComputedStyle(document.querySelector('main') ?? document.body).backgroundColor,
        }
      })
      expect(colours.background).toBe(colours.text)
      expect(colours.heading).not.toBe(colours.text)
      await visitor.screenshot({ path: testInfo.outputPath(`site-${width}.png`), fullPage: true })
      await visitor.close()
    }
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
