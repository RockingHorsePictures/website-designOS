import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Link destinations in the composer (src/editor/LinkPicker.tsx): choose a page, a record or a
// section's anchor instead of typing a path, and name sections so links can go straight to them.
const intro = (id: string, heading: string, anchor?: string) => ({
  type: 'Intro',
  props: { id, heading, body: 'Text', style: 'plain', ...(anchor ? { anchor } : {}) },
})

test('the composer links to pages, records and section anchors', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const target = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Link target ${stamp}`,
      slug: `link-target-${stamp}`,
      summary: 'Link target.',
      composition: {
        root: { props: {} },
        content: [intro('t1', 'About us'), intro('t2', 'Our team', 'our-team')],
      },
    },
  })
  expect(target.ok(), await target.text()).toBe(true)
  const source = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Link source ${stamp}`,
      slug: `link-source-${stamp}`,
      summary: 'Link source.',
      composition: {
        root: { props: {} },
        content: [
          intro('s1', 'Pricing'),
          {
            type: 'CallToAction',
            props: { id: 'cta', heading: 'Talk to us', body: 'Text', label: 'Meet us', href: '/' },
          },
        ],
      },
    },
  })
  expect(source.ok(), await source.text()).toBe(true)
  const ids = [(await target.json()).doc.id as number, (await source.json()).doc.id as number]
  try {
    await page.goto(`/editor/${ids[1]}`)
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toBeVisible()
    const preview = page.frameLocator('iframe').first()

    // Name a section: typed text becomes an anchor name, and the canvas gives it that id.
    await preview.getByText('Pricing').click()
    const anchor = page.getByRole('textbox', { name: 'Anchor name (optional)' })
    await anchor.fill('Our Prices')
    await anchor.blur()
    await expect(anchor).toHaveValue('our-prices')
    await expect(page.getByText('Link to this section with #our-prices.').last()).toBeVisible()
    await expect(preview.locator('#our-prices')).toHaveCount(1)

    // Another page's section, by searching for the page.
    await preview.getByText('Talk to us').click()
    const destination = page.getByRole('textbox', { name: 'Link destination', exact: true })
    await page.getByRole('button', { name: 'Choose…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Choose a link destination' })
    await dialog
      .getByRole('searchbox', { name: 'Search pages and records' })
      .fill(`Link target ${stamp}`)
    await dialog.getByRole('button', { name: new RegExp(`Link target ${stamp}`) }).click()
    await dialog.getByRole('button', { name: /Introduction section “Our team”/ }).click()
    await expect(dialog).toHaveCount(0)
    await expect(destination).toHaveValue(`/link-target-${stamp}#our-team`)

    // A section on this page.
    await page.getByRole('button', { name: 'Choose…' }).click()
    await dialog
      .getByRole('region', { name: 'On this page' })
      .getByRole('button', { name: /Introduction section “Pricing”/ })
      .click()
    await expect(destination).toHaveValue('#our-prices')

    // Typed links are checked as they are typed.
    await destination.fill('javascript:alert(1)')
    await expect(page.getByRole('alert').filter({ hasText: 'Use a page path' })).toBeVisible()
    await destination.fill('#our-prices')

    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = await (await page.request.get(`/api/pages/${ids[1]}?draft=true&depth=0`)).json()
    expect(stored.composition.content[0].props.anchor).toBe('our-prices')
    expect(stored.composition.content[1].props.href).toBe('#our-prices')

    // The site renders a section's anchor name as its id.
    await page.goto(`/api/preview?collection=pages&id=${ids[0]}`)
    await expect(page.locator('#our-team')).toContainText('Our team')
  } finally {
    for (const id of ids) await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
