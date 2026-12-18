import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Composer fields have human labels and only appear when they apply (hiddenFields in
// src/editor/registry/config.tsx).
test('composer fields are labelled and shown only when they apply', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Fields ${stamp}`,
      slug: `fields-${stamp}`,
      summary: 'Field check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Posts',
            props: {
              id: 'posts',
              heading: 'Latest news',
              mode: 'latest',
              categoryId: null,
              postIds: [],
              limit: 3,
            },
          },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/editor/${id}`)
    await page.frameLocator('iframe').first().getByText('Latest news').click()
    const which = page.getByRole('combobox', { name: 'Which posts' })
    const chosen = page.getByRole('group', { name: 'Posts', exact: true })
    const order = page.getByRole('combobox', { name: 'Order' })
    const category = page.getByRole('combobox', { name: 'Category' })
    await expect(which).toBeVisible()
    await expect(page.getByRole('spinbutton', { name: 'How many posts' })).toBeVisible()
    await expect(order).toBeVisible()
    await expect(chosen).toHaveCount(0)
    await expect(category).toHaveCount(0)

    await which.selectOption({ label: 'Choose posts' })
    await expect(chosen).toBeVisible()
    await expect(order).toHaveCount(0)

    await which.selectOption({ label: 'From a category' })
    await expect(category).toBeVisible()
    await expect(chosen).toHaveCount(0)
    await expect(order).toBeVisible()
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
