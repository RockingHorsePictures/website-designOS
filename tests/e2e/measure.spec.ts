import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// First-party measurement (src/lib/measure.ts): a visit from an AI assistant and the page's Core
// Web Vitals reach /api/measure from Live without cookies, and Overview shows them. Counting,
// percentiles and retention are in npm run test:measure. Desktop only.
test('Live measures AI visits and page speed, shown on Overview', async ({ page, browser }) => {
  await login(page)
  await publishWorkspace(page)
  const before = await (await page.request.get('/api/measure')).json()
  expect(before.on).toBe(true)

  const context = await browser.newContext()
  const visitor = await context.newPage()
  const beacon = visitor.waitForRequest(
    (r) => r.url().endsWith('/api/measure') && r.method() === 'POST',
  )
  await visitor.goto('/?utm_source=claude.ai')
  const sent = JSON.parse((await beacon).postData() || '{}') as {
    events: Record<string, unknown>[]
  }
  const visit = sent.events.find((e) => e.t === 'visit')!
  // Only the path, where the visit came from, and nothing that identifies the visitor.
  expect(visit).toMatchObject({ path: '/', landing: true, utm: 'claude.ai' })
  expect(Object.keys(visit).sort()).toEqual(['landing', 'path', 'ref', 't', 'utm'])
  expect((await context.cookies()).length).toBe(0)
  // Leaving the page sends its vitals.
  await visitor.close({ runBeforeUnload: true })
  await context.close()

  await expect
    .poll(
      async () => {
        const now = await (await page.request.get('/api/measure')).json()
        const claude = now.byAssistant.find((a: { assistant: string }) => a.assistant === 'claude')
        return [
          (claude?.visits ?? 0) >
            (before.byAssistant.find((a: { assistant: string }) => a.assistant === 'claude')
              ?.visits ?? 0),
          now.vitals.some((v: { name: string }) => v.name === 'LCP' || v.name === 'CLS'),
        ]
      },
      { timeout: 20_000 },
    )
    .toEqual([true, true])

  await page.goto('/admin')
  const panel = page.getByRole('region', { name: 'Visits and page speed' })
  await panel.scrollIntoViewIfNeeded()
  await expect(
    panel.getByText(/came from ChatGPT, Perplexity, Claude, Copilot or Gemini/),
  ).toBeVisible()
  await expect(panel.getByRole('list', { name: 'Visits by assistant' })).toContainText('Claude')
  await expect(panel.getByRole('heading', { name: 'Page speed (Core Web Vitals)' })).toBeVisible()
  await expect(panel.getByText(/Good|Needs improvement|Poor/).first()).toBeVisible()
})
