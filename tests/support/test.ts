import { test as base } from '@playwright/test'

export { expect } from '@playwright/test'

type Undo = (step: () => Promise<unknown> | unknown) => void

// The browser tests' `test`: Playwright's, plus `undo`. Register how to put something back as
// soon as a test changes it (a record made, a setting changed, a page opened); after the test,
// pass or fail, the steps run newest first, so later changes are undone before what they rely
// on. A step that fails doesn't stop the others; the test then fails with every error.
//
//   const created = await page.request.post('/api/pages', { headers, data })
//   undo(() => page.request.delete(`/api/pages/${id}`, { headers }))
//
// It depends on `page`, so the page and its request context are still open while it runs.
export const test = base.extend<{ undo: Undo }>({
  undo: async ({ page }, runTest) => {
    void page
    const steps: (() => Promise<unknown> | unknown)[] = []
    await runTest((step) => {
      steps.unshift(step)
    })
    const errors: unknown[] = []
    for (const step of steps)
      try {
        await step()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length === 1) throw errors[0]
    if (errors.length) throw new AggregateError(errors, `${errors.length} cleanup steps failed`)
  },
})
