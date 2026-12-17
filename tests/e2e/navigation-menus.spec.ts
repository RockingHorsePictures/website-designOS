import { expect, test, type Page } from '@playwright/test'
import { login } from '../support/auth'

// Menus (src/cms/globals/index.ts, src/lib/navigation.ts): a page picker for links, opening in a
// new tab, dropdowns and mega menus, and adding a new page to a menu.
type Navigation = { primary?: unknown[]; footer?: { id?: string; label: string; url: string }[] }
async function navigationAPI(page: Page) {
  const headers = { Origin: new URL(page.url()).origin }
  const read = async (locale = 'en'): Promise<Navigation> =>
    (await page.request.get(`/api/globals/navigation?depth=0&locale=${locale}`)).json()
  const write = async (data: Navigation, locale = 'en') => {
    const response = await page.request.post(`/api/globals/navigation?locale=${locale}`, {
      headers,
      data,
    })
    expect(response.ok(), await response.text()).toBe(true)
  }
  return { headers, read, write }
}

test('menu links can pick a page, open in a new tab and open menus', async ({ page }) => {
  await login(page)
  const { headers, read, write } = await navigationAPI(page)
  const original = await read()
  const stamp = Date.now()
  const slug = `menu-target-${stamp}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: { title: `Menu target ${stamp}`, slug, summary: 'Menu check.' },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await write({
      primary: [
        ...(original.primary ?? []),
        {
          label: `Explore ${stamp}`,
          menu: 'dropdown',
          links: [{ label: 'Target', url: `/${slug}`, description: 'One line about it' }],
        },
        {
          label: `More ${stamp}`,
          menu: 'mega',
          columns: [
            {
              title: 'Elsewhere',
              links: [{ label: 'Example', url: 'https://example.com', newTab: true }],
            },
          ],
        },
      ],
      footer: [],
    })

    // The page picker in the admin fills in the page's address.
    await page.goto('/admin/globals/navigation')
    const footer = page.locator('#field-footer')
    await footer.getByRole('button', { name: 'Add Link' }).click()
    await page.locator('#field-footer__0__label').fill(`Footer ${stamp}`)
    await footer.getByRole('button', { name: 'Choose a page…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Choose a link destination' })
    await dialog.getByRole('searchbox', { name: 'Search pages and records' }).fill(`${stamp}`)
    await dialog.getByRole('button', { name: new RegExp(`Menu target ${stamp}`) }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('#field-footer__0__url')).toHaveValue(`/${slug}`)
    await page.locator('#field-footer__0__newTab').check()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect
      .poll(async () => (await read()).footer?.[0])
      .toMatchObject({ url: `/${slug}`, newTab: true })

    // The workspace preview shows the menus.
    await page.goto(`/api/preview?collection=pages&id=${id}`)
    const nav = page.getByRole('navigation', { name: 'Main navigation' })
    await nav.getByText(`Explore ${stamp}`, { exact: true }).click()
    await expect(nav.getByRole('link', { name: /Target/ })).toBeVisible()
    await expect(nav.getByText('One line about it')).toBeVisible()
    await nav.getByText(`More ${stamp}`, { exact: true }).click()
    const example = nav.getByRole('link', { name: 'Example' })
    await expect(example).toHaveAttribute('target', '_blank')
    await expect(example).toHaveAttribute('rel', 'noopener noreferrer')
    const footerLink = page
      .getByRole('navigation', { name: 'Footer navigation' })
      .getByRole('link', { name: `Footer ${stamp}` })
    await expect(footerLink).toHaveAttribute('target', '_blank')
  } finally {
    await write({ primary: original.primary ?? [], footer: original.footer ?? [] })
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})

test('a new page can be added to the end of a menu', async ({ page }) => {
  await login(page)
  const { headers, read, write } = await navigationAPI(page)
  const original = await read()
  const stamp = Date.now()
  await write({ footer: [{ label: 'Privacy', url: '/privacy' }] })
  const privacy = (await read()).footer![0]
  await write({ footer: [{ ...privacy, label: 'Confidentialité' }] }, 'fr')
  let id: number | undefined
  try {
    await page.goto('/admin')
    await page.getByRole('button', { name: 'New page' }).click()
    await page.getByLabel('Page title').fill(`Added ${stamp}`)
    await page.getByLabel('Add to navigation').selectOption({ label: 'Footer (at the end)' })
    await page.getByRole('button', { name: 'Create and open composer' }).click()
    await expect(page).toHaveURL(/\/editor\/\d+/)
    id = Number(page.url().match(/\/editor\/(\d+)/)![1])
    const footer = (await read()).footer!
    expect(footer.map((l) => [l.label, l.url])).toEqual([
      ['Privacy', '/privacy'],
      [`Added ${stamp}`, `/added-${stamp}`],
    ])
    // Other languages' labels are kept.
    expect((await read('fr')).footer![0].label).toBe('Confidentialité')
  } finally {
    await write({ footer: original.footer ?? [] })
    if (id) await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
