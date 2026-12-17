import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Form fields get their stored keys from their labels (src/lib/form-keys.ts). Also covers reading,
// saving and deleting one form at /api/forms/:id, which the submission route shares with Payload.
test('form field keys come from labels and stay put', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const created = await page.request.post('/api/forms', {
    headers,
    data: {
      title: `Keys ${stamp}`,
      fields: [
        { label: 'Your name', type: 'text' },
        { label: 'Company size', type: 'select', options: [{ label: '1–10 people' }] },
      ],
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const form = (await created.json()).doc
  let deleted = false
  try {
    expect((await page.request.get(`/api/forms/${form.id}?depth=0`)).ok()).toBe(true)
    expect(form.fields.map((f: { name: string }) => f.name)).toEqual(['your_name', 'company_size'])
    expect(form.fields[1].options[0].value).toBe('1_10_people')

    // Renaming a label keeps the key; a key used twice is refused.
    const renamed = await page.request.patch(`/api/forms/${form.id}`, {
      headers,
      data: { fields: [{ ...form.fields[0], label: 'Full name', name: '' }, form.fields[1]] },
    })
    expect(renamed.ok(), await renamed.text()).toBe(true)
    expect((await renamed.json()).doc.fields[0].name).toBe('your_name')
    const twice = await page.request.patch(`/api/forms/${form.id}`, {
      headers,
      data: { fields: [form.fields[0], { ...form.fields[1], name: 'your_name' }] },
    })
    expect(twice.status()).toBe(400)
    expect(await twice.text()).toContain('Two fields use the key')

    // In the admin, a new field needs only a label.
    await page.goto(`/admin/collections/forms/${form.id}`)
    await page.locator('#field-fields').getByRole('button', { name: 'Add Field' }).click()
    await page.locator('#field-fields__2__label').fill('Phone number')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('#field-fields__2__name')).toHaveValue('phone_number')
    deleted = (await page.request.delete(`/api/forms/${form.id}`, { headers })).ok()
    expect(deleted).toBe(true)
  } finally {
    if (!deleted) await page.request.delete(`/api/forms/${form.id}`, { headers })
  }
})
