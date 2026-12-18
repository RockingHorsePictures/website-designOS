import { test, expect } from '@playwright/test'
import { login } from './auth'
import { publishWorkspace } from './helpers'
test('whole-site release controls isolate edits, retain Preview and require unlocking', async ({
  page,
  request,
}) => {
  await login(page)
  await expect(
    page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening)/ }),
  ).toBeVisible()
  const originalTheme = await (await page.request.get('/api/globals/theme?depth=0')).json()
  const headers = { Origin: new URL(page.url()).origin }
  try {
    await page.goto('/admin/globals/theme')
    await page.getByText('Approvals & locks', { exact: true }).click()
    await page.getByLabel('Background approval', { exact: true }).selectOption('locked')
    await expect(
      page.getByText('Approval saved. Reload this record before making further edits.'),
    ).toBeVisible()
    const blocked = await page.request.post('/api/globals/theme', {
      headers,
      data: { canvas: '#112233' },
    })
    expect(blocked.status()).toBe(423)
    await page.reload()
    await page.getByText('Approvals & locks', { exact: true }).click()
    await page.getByLabel('Background approval', { exact: true }).selectOption('approved')
    await expect(
      page.getByText('Approval saved. Reload this record before making further edits.'),
    ).toBeVisible()
    await publishWorkspace(page)
    await page.request.post('/api/globals/theme', { headers, data: { canvas: '#112233' } })
    expect(await (await request.get('/')).text()).not.toContain('--color-canvas:#112233')
    await page.goto('/admin')
    // The status bar on every admin screen carries the path; Overview's panel can unpublish.
    const bar = page.getByRole('region', { name: 'Site status' })
    const panel = page.getByRole('region', { name: 'Site publishing' })
    await expect(bar).toContainText(/1 edit not in Preview/)
    await bar.getByRole('button', { name: 'What changed', exact: true }).click()
    const changes = page.getByRole('dialog', { name: 'What changed' })
    await expect(changes.getByRole('link', { name: 'Theme tokens' })).toBeVisible()
    await expect(changes).toContainText('#112233')
    await changes.getByRole('button', { name: 'Close' }).click()
    await bar.getByRole('button', { name: 'Save to Preview', exact: true }).click()
    await expect(bar.getByRole('status')).toContainText('Saved to Preview')
    await expect(bar).toContainText('All edits in Preview')
    // Preview is private: people signed in see it; anyone else is asked to sign in.
    expect(await (await page.request.get('/preview')).text()).toContain('--color-canvas:#112233')
    const anonymousPreview = await request.get('/preview')
    expect(new URL(anonymousPreview.url()).pathname).toBe('/preview-access')
    expect(await anonymousPreview.text()).not.toContain('--color-canvas:#112233')
    expect(await (await request.get('/')).text()).not.toContain('--color-canvas:#112233')
    await bar.getByRole('button', { name: 'Publish to Live', exact: true }).click()
    await bar.getByRole('button', { name: 'Publish now', exact: true }).click()
    await expect(bar.getByRole('status')).toContainText('Published to Live')
    await expect(bar.getByRole('button', { name: 'Publish to Live', exact: true })).toBeDisabled()
    expect(await (await request.get('/')).text()).toContain('--color-canvas:#112233')
    await page.goto('/preview')
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Services', exact: true })
      .click()
    await expect(page).toHaveURL(/\/preview\/services$/)
    await page.goto('/admin')
    await panel.getByRole('button', { name: 'Unpublish site', exact: true }).click()
    await panel.getByRole('button', { name: 'Confirm unpublish', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('Coming soon')
    expect(await (await request.get('/')).text()).toContain('Coming soon')
    expect(await (await page.request.get('/preview')).text()).toContain('--color-canvas:#112233')
    expect((await request.get('/api/globals/theme')).status()).toBe(403)
  } finally {
    await page.request.post('/api/globals/theme', {
      headers,
      data: { canvas: originalTheme.canvas },
    })
    await page.goto('/admin')
    await publishWorkspace(page)
  }
})

test('a share link opens private Preview until it is revoked', async ({ page, browser }) => {
  await login(page)
  await expect(page).toHaveURL(/\/admin$/)
  const panel = page.getByRole('region', { name: 'Preview access' })
  await expect(panel.getByRole('heading', { name: 'Who can see Preview' })).toBeVisible()
  await expect(panel.getByText(/^Private: people signed in here/)).toBeVisible()
  await panel.getByLabel('Link lasts').selectOption('1')
  await panel.getByRole('button', { name: 'Create share link' }).click()
  const link = await panel.getByLabel('Share link').inputValue()
  expect(link).toMatch(/\/preview\?share=\d+\.\d+\.[\w-]{43}$/)
  await expect(panel.getByText(/^Works until /)).toBeVisible()

  // Someone who is not signed in.
  const guest = await browser.newContext()
  try {
    const visitor = await guest.newPage()
    await visitor.goto('/preview')
    await expect(visitor).toHaveURL(/\/preview-access\?next=%2Fpreview$/)
    await expect(visitor.getByRole('heading', { name: 'This preview is private' })).toBeVisible()
    await visitor.goto(link)
    await expect(visitor).toHaveURL(/\/preview$/)
    await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible()
    await visitor
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Services', exact: true })
      .click()
    await expect(visitor).toHaveURL(/\/preview\/services$/)

    await panel.getByRole('button', { name: 'Revoke all share links' }).click()
    await expect(panel.getByRole('status')).toContainText('Every share link has stopped working')
    await visitor.goto('/preview/services')
    await expect(visitor).toHaveURL(/\/preview-access\?next=%2Fpreview%2Fservices$/)
    await visitor.goto(link)
    await expect(visitor).toHaveURL(/\/preview-access/)

    // Public Preview needs no link; private again afterwards.
    await panel.getByRole('button', { name: 'Make Preview public' }).click()
    await expect(panel.getByText(/^Public: anyone who knows the address/)).toBeVisible()
    await visitor.goto('/preview')
    await expect(visitor).toHaveURL(/\/preview$/)
  } finally {
    await guest.close()
    await page.request.post('/api/preview-access', {
      headers: { Origin: new URL(page.url()).origin },
      data: { action: 'access', access: 'private' },
    })
  }
})
