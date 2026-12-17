import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Web addresses made from titles (src/editor/SlugField.tsx, slugField in
// src/cms/fields/shared.ts), Duplicate, and the New page dialog.
test('a new record takes its address from the title, and Duplicate makes a valid one @mobile', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  await page.goto('/admin/collections/services/create')
  await page.getByLabel('Title').first().fill(`Brand strategy ${stamp}`)
  const slug = page.getByLabel('Web address')
  await expect(slug).toHaveValue(`brand-strategy-${stamp}`)
  // A typed address is kept when the title changes.
  await slug.fill(`brand-${stamp}`)
  await page.getByLabel('Title').first().fill(`Brand strategy and naming ${stamp}`)
  await expect(slug).toHaveValue(`brand-${stamp}`)
  await page.getByLabel('Summary').fill('Naming and positioning.')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/collections\/services\/\d+/)
  const id = Number(page.url().match(/services\/(\d+)/)![1])
  const ids = [id]
  try {
    const copy = await page.request.post(`/api/services/${id}/duplicate?draft=true`, { headers })
    expect(copy.ok(), await copy.text()).toBe(true)
    const copied = (await copy.json()).doc as { id: number; slug: string }
    ids.push(copied.id)
    expect(copied.slug).toBe(`brand-${stamp}-copy`)
  } finally {
    for (const one of ids) await page.request.delete(`/api/services/${one}`, { headers })
  }
})

test('the New page dialog keeps hyphens typed in the address and makes no summary up', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  await page.goto('/admin')
  await page.getByRole('button', { name: /New page/ }).click()
  const dialog = page.getByRole('dialog', { name: 'New page' })
  await dialog.getByLabel('Page title').fill(`About ${stamp}`)
  const address = dialog.getByLabel('Web address')
  await expect(address).toHaveValue(`about-${stamp}`)
  await address.fill('')
  await address.pressSequentially(`about-us-${stamp}`)
  await expect(address).toHaveValue(`about-us-${stamp}`)
  await dialog.getByRole('button', { name: 'Create and open composer' }).click()
  await expect(page).toHaveURL(/\/editor\/\d+/)
  const id = page.url().match(/editor\/(\d+)/)![1]
  try {
    const doc = await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()
    expect(doc.slug).toBe(`about-us-${stamp}`)
    expect(doc.summary ?? '').toBe('')
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
