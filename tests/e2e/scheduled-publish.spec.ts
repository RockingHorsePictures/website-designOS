import { expect, test, type Page } from '@playwright/test'
import pg from 'pg'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Whole-site scheduled publishing: "Publish later" puts the reviewed Preview on Live at a set
// time through the authenticated job runner (src/lib/scheduled-publish.ts). Tests move the due
// time into the past in the database instead of waiting.
const state = async (page: Page) =>
  (await (await page.request.get('/api/publication')).json()) as { preview: number; live: number }

test('the Preview can be published later, cancelled, and runs when due', async ({
  page,
  request,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  await publishWorkspace(page)
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const due = () =>
    db.query(`UPDATE payload_jobs SET wait_until = now() - interval '10 minutes'
               WHERE task_slug = 'publishSite' AND completed_at IS NULL AND has_error IS NOT TRUE`)
  const runJobs = async () =>
    expect((await page.request.get('/api/payload-jobs/run?allQueues=true')).ok()).toBe(true)
  const slug = `later-${Date.now()}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: { title: `Later ${slug}`, slug, summary: 'Scheduled publishing check.' },
  })
  const id: number = (await created.json()).doc.id
  try {
    const before = await state(page)
    const saved = await page.request.post('/api/publication', {
      headers,
      data: { action: 'preview', expected: before.preview },
    })
    expect(saved.ok()).toBe(true)
    const { preview } = await state(page)

    // Schedule from the bar, then cancel.
    await page.goto('/admin')
    const bar = page.getByRole('region', { name: 'Site status' })
    await bar.getByRole('button', { name: 'Publish to Live', exact: true }).click()
    const dialog = bar.getByRole('alertdialog', { name: 'Publish to Live' })
    await dialog.getByLabel('or at').fill('2099-01-01T09:00')
    await dialog.getByRole('button', { name: 'Publish later' }).click()
    await expect(bar.getByRole('status')).toContainText('Choose a time within the next year.')
    const tomorrow = new Date(Date.now() + 86_400_000)
    const local = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16)
    await dialog.getByLabel('or at').fill(local)
    await dialog.getByRole('button', { name: 'Publish later' }).click()
    await expect(bar.getByRole('status')).toContainText(`Preview v${preview} will go live`)
    await expect(bar.getByText(`v${preview} goes live`)).toBeVisible()
    await bar.getByRole('button', { name: 'Cancel scheduled publish' }).click()
    await expect(bar.getByRole('status')).toHaveText('Scheduled publish cancelled.')
    await expect(bar.getByText(`v${preview} goes live`)).toHaveCount(0)

    // Scheduled again and due: the job runner publishes exactly that Preview.
    const at = new Date(Date.now() + 3_600_000).toISOString()
    const schedule = () =>
      page.request.post('/api/publication', {
        headers,
        data: { action: 'schedule', expected: preview, at },
      })
    expect((await schedule()).ok()).toBe(true)
    await due()
    await page.reload()
    await expect(bar.getByText(`v${preview} was due`)).toBeVisible()
    await expect(bar.getByRole('note')).toContainText('The scheduled publish hasn’t run.')
    expect((await request.get(`/${slug}`)).status()).toBe(404)
    // Only an administrator or the scheduler's secret may run jobs.
    expect((await request.get('/api/payload-jobs/run?allQueues=true')).ok()).toBe(false)
    await runJobs()
    await expect.poll(async () => (await state(page)).live).toBe(preview)
    expect((await request.get(`/${slug}`)).status()).toBe(200)
    await page.reload()
    await expect(bar.getByText(/goes live|was due/)).toHaveCount(0)

    // A schedule made before Live changed is cancelled by that change.
    await page.request.patch(`/api/pages/${id}`, { headers, data: { summary: 'Changed again.' } })
    const next = await page.request.post('/api/publication', {
      headers,
      data: { action: 'preview', expected: preview },
    })
    expect(next.ok()).toBe(true)
    const newer = (await state(page)).preview
    expect(
      (
        await page.request.post('/api/publication', {
          headers,
          data: { action: 'schedule', expected: newer, at },
        })
      ).ok(),
    ).toBe(true)
    await page.request.post('/api/publication', {
      headers,
      data: { action: 'restore', expected: preview, release: before.live },
    })
    await page.reload()
    await expect(bar.getByText(`v${newer} goes live`)).toHaveCount(0)

    // A schedule that finds Live changed anyway does nothing and says why.
    await page.request.post('/api/publication', {
      headers,
      data: { action: 'schedule', expected: newer, at },
    })
    await db.query(
      `UPDATE payload_jobs SET input = jsonb_set(input, '{expectedLive}', '999999')
        WHERE task_slug = 'publishSite' AND completed_at IS NULL AND has_error IS NOT TRUE`,
    )
    await due()
    await runJobs()
    await page.reload()
    await expect(bar.getByRole('note')).toContainText(
      `The scheduled publish of v${newer} didn’t happen: Live changed after this was scheduled, so nothing was published.`,
    )
    expect((await state(page)).live).toBe(before.live)

    // The internal action can't be called directly.
    const direct = await page.request.post('/api/publication', {
      headers,
      data: { action: 'scheduled-publish', expected: before.live, release: newer },
    })
    expect(direct.status()).toBe(400)

    const log = await (
      await page.request.get('/api/audit-log?sort=-createdAt&limit=20&depth=0')
    ).json()
    const summaries = log.docs.map((d: { summary: string }) => d.summary)
    expect(summaries).toEqual(
      expect.arrayContaining([
        `Published release #${preview} to the live site, as scheduled`,
        `Cancelled the scheduled publish of release #${newer}, because Live changed`,
        `Cancelled the scheduled publish of release #${preview}`,
        expect.stringMatching(new RegExp(`^Scheduled release #${preview} to go live at `)),
        expect.stringMatching(
          new RegExp(`^The scheduled publish of release #${newer} didn't happen: Live changed`),
        ),
      ]),
    )
  } finally {
    await db.end()
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
