import { expect, test } from '@playwright/test'
import pg from 'pg'
import sharp from 'sharp'
import { login } from '../support/auth'

// An AI-written image description is marked for checking; a person confirms it as it is.
test('a person confirms an AI-written image description', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const upload = await page.request.post('/api/media', {
    headers,
    multipart: {
      _payload: JSON.stringify({ alt: `A blue square ${stamp}` }),
      file: {
        name: `alt-${stamp}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: { width: 32, height: 32, channels: 3, background: '#335599' },
        })
          .png()
          .toBuffer(),
      },
    },
  })
  expect(upload.ok(), await upload.text()).toBe(true)
  const { doc } = await upload.json()
  expect(doc.altSource).toBe('manual')
  const source = async () =>
    (await (await page.request.get(`/api/media/${doc.id}?depth=0`)).json()).altSource
  // As the AI connection leaves it (that rule is covered by test:ai-live).
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    await db.query(`UPDATE media SET alt_source = 'ai-draft' WHERE id = $1`, [doc.id])
  } finally {
    await db.end()
  }
  try {
    await page.goto(`/admin/collections/media/${doc.id}`)
    const note = page.getByRole('note', { name: 'AI-written description' })
    await expect(note).toContainText('AI wrote this description')
    await expect(page.getByText('Written by AI: check it')).toBeVisible()
    await note.getByRole('button', { name: 'Confirm description' }).click()
    await expect(page.getByText('Confirmed. Save to apply.')).toBeVisible()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(source).toBe('manual')
    await page.reload()
    await expect(page.getByText('Written or confirmed by a person')).toBeVisible()
    await expect(page.getByRole('note', { name: 'AI-written description' })).toHaveCount(0)
  } finally {
    await page.request.delete(`/api/media/${doc.id}`, { headers })
  }
})
