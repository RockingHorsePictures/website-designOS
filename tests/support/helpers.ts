import { expect, type Page } from '@playwright/test'
import pg from 'pg'
export async function publishWorkspace(page: Page) {
  const headers = { Origin: new URL(page.url()).origin }
  let state = await (await page.request.get('/api/publication')).json()
  const preview = await page.request.post('/api/publication', {
    headers,
    data: { action: 'preview', expected: state.preview },
  })
  expect(preview.ok(), await preview.text()).toBe(true)
  state = await (await page.request.get('/api/publication')).json()
  const live = await page.request.post('/api/publication', {
    headers,
    data: { action: 'publish', expected: state.preview },
  })
  expect(live.ok(), await live.text()).toBe(true)
}
export async function openWorkspacePreview(page: Page) {
  const home = await (await page.request.get('/api/pages?where[slug][equals]=home')).json()
  await page.goto(`/api/preview?collection=pages&id=${home.docs[0].id}`)
}
// Every test sends enquiries from the same address, so the per-sender limit (5 in 10 minutes,
// src/app/api/forms/[id]/route.ts) would make the suite depend on timing. Tests that send
// enquiries start from a clean count.
export async function resetFormLimits() {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    await db.query("DELETE FROM designos_rate_limits WHERE bucket IN ('form-sender', 'form-site')")
  } finally {
    await db.end()
  }
}
