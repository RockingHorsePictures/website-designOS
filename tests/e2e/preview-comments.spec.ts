import { test, expect, request as http } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// People signed in to the admin comment on Preview pages, quoting the words they mean; the comments
// are listed under Admin → Preview comments, where they are resolved and reopened.
test('signed-in people comment on the Preview and resolve the comments @mobile', async ({
  page,
}, testInfo) => {
  const stamp = `c${Date.now()}`
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  // The admin marks this browser as an editor's once its status bar has loaded, which is what
  // lets the public site show the edit bar (src/editor/StatusBar.tsx).
  await expect.poll(() => page.evaluate(() => localStorage.getItem('designos-editor'))).toBe('1')
  await publishWorkspace(page)
  const base = testInfo.project.use.baseURL || 'http://localhost:3000'

  // Nobody else reads or writes them.
  const visitor = await http.newContext({ baseURL: base })
  try {
    expect((await visitor.get('/api/preview-comments?path=/')).status()).toBe(401)
    const anonymous = await visitor.post('/api/preview-comments', {
      headers: { Origin: base },
      data: { action: 'add', path: '/', body: 'x' },
    })
    expect(anonymous.status()).toBe(401)
  } finally {
    await visitor.dispose()
  }
  const elsewhere = await page.request.post('/api/preview-comments', {
    headers: { Origin: 'https://elsewhere.example' },
    data: { action: 'add', path: '/', body: 'x' },
  })
  expect(elsewhere.status()).toBe(403)

  await page.goto('/preview')
  const bar = page.getByRole('navigation', { name: 'Edit this site' })
  const toggle = bar.getByRole('button', { name: /^Comments/ })
  await expect(toggle).toBeVisible()
  // Select the page's heading, then open Comments: it is quoted.
  const heading = (await page.locator('main h1').first().textContent())!.trim()
  await page.evaluate(() => {
    const range = document.createRange()
    range.selectNodeContents(document.querySelector('main h1')!)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await toggle.click()
  const panel = page.getByRole('region', { name: 'Comments on this page' })
  await expect(panel.getByText(`About: “${heading.replace(/\s+/g, ' ')}`)).toBeVisible()
  await panel.getByLabel('Your comment').fill(`Shorter heading, please ${stamp}.`)
  await panel.getByRole('button', { name: 'Add comment' }).click()
  const comment = panel.getByRole('listitem').filter({ hasText: stamp })
  await expect(comment).toContainText('You')
  await expect(comment.locator('blockquote')).toContainText(heading.slice(0, 20))
  await expect(toggle).toHaveText(/Comments \(\d+\)/)
  await page.screenshot({ path: testInfo.outputPath('comments.png') })
  await comment.getByRole('button', { name: 'Resolve' }).click()
  await expect(panel.getByRole('listitem').filter({ hasText: stamp })).toHaveCount(0)
  await panel.getByRole('button', { name: /Show \d+ resolved/ }).click()
  await expect(panel.getByRole('listitem').filter({ hasText: stamp })).toContainText('Resolved by')

  // Admin → Preview comments lists it with a link back to the page.
  await page.goto('/admin/preview-comments')
  await page.getByRole('button', { name: 'Resolved', exact: true }).click()
  const listed = page.getByRole('listitem').filter({ hasText: stamp })
  await expect(listed.getByRole('link', { name: 'the home page' })).toHaveAttribute(
    'href',
    '/preview',
  )
  await listed.getByRole('button', { name: 'Reopen' }).click()
  await expect(listed).toHaveCount(0)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.getByRole('listitem').filter({ hasText: stamp })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('admin.png'), fullPage: true })
  // Custom screens keep the header's Search, bell and Help (phones have them in the menu).
  if (testInfo.project.name !== 'mobile') {
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Help: Preview comments' })).toBeVisible()
    await page.keyboard.press('Escape')
  }

  // The author deletes it.
  await page.goto('/preview')
  await bar.getByRole('button', { name: /^Comments/ }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await panel
    .getByRole('listitem')
    .filter({ hasText: stamp })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(panel.getByRole('listitem').filter({ hasText: stamp })).toHaveCount(0)
})
