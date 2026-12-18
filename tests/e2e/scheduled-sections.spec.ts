import { expect, test } from '@playwright/test'
import pg from 'pg'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Scheduled sections (src/lib/schedule.ts): Live leaves out sections outside their window, and a
// job queued at each start or end renders the cached Live pages again then
// (src/lib/schedule-refresh.ts).
test('sections show only within their schedule, and Live catches up on time', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const slug = `scheduled-${stamp}`
  const at = (offset: number) => new Date(Date.now() + offset).toISOString()
  const soon = at(60_000)
  const text = (id: string, heading: string, schedule?: { from?: string; until?: string }) => ({
    type: 'Text',
    props: { id, heading, body: `${heading} text.`, width: 'narrow', anchor: id, schedule },
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Scheduled ${stamp}`,
      slug,
      summary: 'Scheduled sections check.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [
          text('always', 'Always here'),
          text('soon', 'Coming soon', { from: soon }),
          text('ended', 'Already ended', { until: at(-3_600_000) }),
          text('later', 'Much later', { from: at(2 * 86_400_000) }),
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    // A window that ends before it starts is refused (drafts are checked when published).
    const backwards = await page.request.patch(`/api/pages/${id}`, {
      headers,
      data: {
        _status: 'published',
        composition: {
          root: { props: {} },
          content: [text('always', 'Always here', { from: at(3_600_000), until: at(0) })],
        },
      },
    })
    expect(backwards.ok()).toBe(false)

    // The composer shows every section, each scheduled one with a note and the Schedule field.
    await page.goto(`/editor/${id}`)
    const preview = page.frameLocator('iframe').first()
    await expect(preview.locator('#soon')).toHaveClass(/editing-scheduled/)
    await expect(preview.locator('#soon .editing-schedule-note')).toHaveText(
      /^Not shown yet: shown from /,
    )
    await expect(preview.locator('#ended .editing-schedule-note')).toHaveText(
      /^No longer shown: was shown until /,
    )
    await expect(preview.locator('#always')).not.toHaveClass(/editing-scheduled/)
    await preview.getByRole('heading', { name: 'Much later' }).click()
    const from = page.getByLabel('Show from (optional)').filter({ visible: true })
    await expect(from).toHaveValue(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
    await expect(
      page.getByText(/^Not shown yet: shown from /).filter({ visible: true }),
    ).toBeVisible()
    await from.scrollIntoViewIfNeeded()
    await page.screenshot({ path: testInfo.outputPath('composer.png') })

    await publishWorkspace(page)
    const live = async () => (await page.request.get(`/${slug}`)).text()
    const first = await live()
    expect(first).toContain('Always here')
    for (const hidden of ['Coming soon', 'Already ended', 'Much later'])
      expect(first).not.toContain(hidden)

    // Publishing queued a refresh for each future start or end.
    const jobs = await db.query(
      `SELECT wait_until FROM payload_jobs
        WHERE task_slug = 'refreshLive' AND completed_at IS NULL ORDER BY wait_until`,
    )
    const times = jobs.rows.map((row) => new Date(row.wait_until).getTime())
    expect(times).toContain(Date.parse(soon))
    expect(times.some((t) => t > Date.now() + 86_400_000)).toBe(true)

    // When the time comes the cached page still shows the old content, until the job runs.
    await expect
      .poll(() => Date.now(), { timeout: 70_000, intervals: [1000] })
      .toBeGreaterThan(Date.parse(soon))
    expect(await live()).not.toContain('Coming soon')
    expect((await page.request.get('/api/payload-jobs/run?allQueues=true')).ok()).toBe(true)
    await expect.poll(live, { timeout: 20_000 }).toContain('Coming soon')
    const now = await live()
    expect(now).not.toContain('Already ended')
    expect(now).not.toContain('Much later')
  } finally {
    await db.end()
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
