import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import type { UpdatesState } from '../../src/lib/site-updates'

// Overview → Design OS updates (src/editor/Updates.tsx). The panel's states are served by a stand-in
// for /api/updates, since a test site has no GitHub repository; the route itself is checked as the
// real one answers on a site without one. Its GitHub side is tested in scripts/test-updates.ts.
const base: UpdatesState = {
  repository: 'acme/site',
  workflow: 'on',
  current: '1.0.0',
  latest: { version: '1.2.0', url: 'https://github.test/releases/v1.2.0' },
  key: { saved: true, savedBy: 'Sam', savedAt: null, expiresAt: null, problem: null },
  keyLink: 'https://github.com/settings/personal-access-tokens/new?name=x',
  replaceWorkflow: null,
  pull: null,
  run: null,
  installing: null,
  installed: null,
}
const ready: UpdatesState = {
  ...base,
  pull: {
    number: 7,
    url: 'https://github.test/acme/site/pull/7',
    tag: 'v1.2.0',
    state: 'ready',
    reasons: [],
    previewURL: 'https://site-git-update.vercel.test',
    workflowChanges: false,
  },
}

test('the real route answers administrators, and refuses to act without a key', async ({
  page,
}) => {
  await login(page)
  const state = await page.request.get('/api/updates')
  expect(state.status()).toBe(200)
  expect(state.headers()['cache-control']).toContain('no-store')
  const check = await page.request.post('/api/updates', { data: { action: 'check' } })
  expect(check.status()).toBeGreaterThanOrEqual(400)
  expect((await check.json()).error).toBeTruthy()
  const unknown = await page.request.post('/api/updates', { data: { action: 'merge-anything' } })
  expect(unknown.status()).toBe(400)
})

test('an administrator sets up the key, then installs a tested update', async ({ page }) => {
  await login(page)
  let state: UpdatesState = { ...base, key: { ...base.key, saved: false } }
  const posts: Record<string, unknown>[] = []
  await page.route('**/api/dashboard', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), installsUpdates: true } })
  })
  await page.route('**/api/updates', async (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON()
      posts.push(body)
      if (body.action === 'save-key') state = ready
      if (body.action === 'install')
        state = {
          ...base,
          installing: { tag: 'v1.2.0', at: new Date().toISOString(), by: 'Sam' },
        }
    }
    await route.fulfill({ json: state })
  })
  await page.goto('/admin')
  const panel = page.getByRole('complementary', { name: 'Design OS updates' })
  await expect(panel).toContainText('Design OS 1.2.0 is available')
  await expect(panel.getByRole('link', { name: /Open GitHub.s form/ })).toHaveAttribute(
    'href',
    base.keyLink!,
  )
  await panel.getByLabel('Paste the key here').fill('github_pat_example')
  await panel.getByRole('button', { name: 'Save key' }).click()
  await expect(panel).toContainText('Design OS 1.2.0 is ready to install')
  expect(posts[0]).toEqual({ action: 'save-key', key: 'github_pat_example' })
  await expect(panel.getByRole('link', { name: 'See the preview' })).toHaveAttribute(
    'href',
    'https://site-git-update.vercel.test',
  )
  await expect(panel.getByRole('link', { name: /What.s new/ })).toBeVisible()

  await panel.getByRole('button', { name: 'Install update' }).click()
  const dialog = page.getByRole('dialog', { name: 'Install Design OS 1.2.0?' })
  await expect(dialog).toContainText('backed up first')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect(posts).toHaveLength(1)
  await panel.getByRole('button', { name: 'Install update' }).click()
  await dialog.getByRole('button', { name: 'Install now' }).click()
  await expect(panel).toContainText('Installing Design OS 1.2.0…')
  expect(posts[1]).toEqual({ action: 'install' })
})

test('updates needing attention, an old workflow and a failed install are explained', async ({
  page,
}) => {
  await login(page)
  let state: UpdatesState = {
    ...ready,
    pull: {
      ...ready.pull!,
      state: 'attention',
      reasons: ["The update's tests failed. Its pull request shows why."],
    },
  }
  await page.route('**/api/dashboard', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), installsUpdates: true } })
  })
  await page.route('**/api/updates', (route) => route.fulfill({ json: state }))
  const panel = page.getByRole('complementary', { name: 'Design OS updates' })
  await page.goto('/admin')
  await expect(panel).toContainText('needs attention')
  await expect(panel).toContainText('tests failed')
  await expect(panel.getByRole('button', { name: 'Install update' })).toHaveCount(0)
  await expect(panel.getByRole('link', { name: 'Open the update' })).toBeVisible()

  state = {
    ...ready,
    workflow: 'old',
    replaceWorkflow: {
      text: 'name: Design OS updates',
      editURL: 'https://github.com/acme/site/edit/main/.github/workflows/designos-update.yml',
    },
  }
  await page.goto('/admin')
  await expect(panel).toContainText('One step before updates install from here')
  await expect(panel.getByRole('link', { name: 'Open it in GitHub' })).toHaveAttribute(
    'href',
    state.replaceWorkflow!.editURL,
  )

  const at = new Date(Date.now() - 60_000).toISOString()
  state = {
    ...base,
    installing: { tag: 'v1.2.0', at, by: 'Sam' },
    run: {
      status: 'completed',
      conclusion: 'failure',
      url: 'https://github.test/run/9',
      at: new Date().toISOString(),
    },
  }
  await page.goto('/admin')
  await expect(panel).toContainText(/wasn.t installed/)
  await expect(panel.getByRole('link', { name: 'See why' })).toHaveAttribute(
    'href',
    'https://github.test/run/9',
  )
})
