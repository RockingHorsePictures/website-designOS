import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { resetFormLimits } from '../support/helpers'

// Enquiries by status, downloaded as a spreadsheet, and replied to (src/editor/EnquiryFilters.tsx,
// EnquiryReply.tsx, src/lib/enquiry-csv.ts).
test('enquiries can be filtered, downloaded and replied to', async ({ page, request }) => {
  await resetFormLimits()
  // Signed out, the download is refused.
  expect((await request.get('/api/form-submissions/export.csv')).status()).toBe(403)

  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const send = async (name: string, email: string) => {
    const sent = await page.request.post('/api/forms/contact', {
      headers: { Accept: 'application/json' },
      data: { name, email, message: `Hello from ${name}\nSecond line`, page: '/' },
    })
    expect(sent.ok(), await sent.text()).toBe(true)
    return (
      await (await page.request.get(`/api/form-submissions?where[email][equals]=${email}`)).json()
    ).docs[0] as { id: number }
  }
  const spamEmail = `spam-${stamp}@example.test`
  const keptEmail = `kept-${stamp}@example.test`
  const spam = await send('=SUM(1+1)', spamEmail)
  const kept = await send('Grace Hopper', keptEmail)
  try {
    const marked = await page.request.patch(`/api/form-submissions/${spam.id}`, {
      headers,
      data: { status: 'spam' },
    })
    expect(marked.ok(), await marked.text()).toBe(true)

    // Filter by status, then download what is shown.
    await page.goto('/admin/collections/form-submissions')
    const filters = page.getByRole('navigation', { name: 'Enquiries by status' })
    await expect(filters.getByRole('link', { name: /^New \d+$/ })).toBeVisible()
    await filters.getByRole('link', { name: /^Spam/ }).click()
    await expect(filters.getByRole('link', { name: /^Spam/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download spam as a spreadsheet (CSV)' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toMatch(/^enquiries-\d{4}-\d{2}-\d{2}\.csv$/)
    const csv = await readFile((await download.path())!, 'utf8')
    expect(csv).toContain(spamEmail)
    expect(csv).not.toContain(keptEmail)
    expect(csv).toContain(`'=SUM(1+1)`)
    expect(csv).toContain('"Hello from')
    const log = await (
      await page.request.get(
        '/api/audit-log?where[action][equals]=exported&sort=-createdAt&limit=1',
      )
    ).json()
    // Each download is recorded (administrators can read the audit log).
    expect(log.docs[0].summary).toMatch(/^Downloaded \d+ enquir(y|ies) as a spreadsheet \(spam\)$/)

    // Reply by email, then mark it replied.
    await page.goto(`/admin/collections/form-submissions/${kept.id}`)
    const reply = page.getByRole('link', { name: 'Reply by email' })
    await expect(reply).toHaveAttribute(
      'href',
      new RegExp(
        `^mailto:${keptEmail.replace(/[.@]/g, (c) => (c === '@' ? '%40' : '\\.'))}\\?subject=Re%3A%20your%20enquiry&body=`,
      ),
    )
    await page.getByRole('button', { name: 'Mark as replied' }).click()
    await expect
      .poll(
        async () =>
          (await (await page.request.get(`/api/form-submissions/${kept.id}`)).json()).status,
      )
      .toBe('replied')
    await expect(page.getByRole('button', { name: 'Mark as replied' })).toBeHidden()
  } finally {
    for (const { id } of [spam, kept])
      await page.request.delete(`/api/form-submissions/${id}`, { headers })
  }
})
