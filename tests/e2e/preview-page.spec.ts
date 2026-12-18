import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Preview page saves unsaved changes, then opens the page's draft as visitors would see it, in a
// tab of its own (src/editor/PageComposer.tsx, src/app/api/preview/route.ts).
test('Preview page saves and opens the draft in its own tab', async ({ page, context }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const slug = `preview-button-${stamp}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Preview button ${stamp}`,
      slug,
      summary: 'Preview button check.',
      composition: {
        root: { props: {} },
        content: [
          { type: 'Intro', props: { id: 'a', heading: 'Before', body: 'x', style: 'plain' } },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/editor/${id}`)
    await page.frameLocator('iframe').first().getByText('Before').click()
    const heading = page.getByRole('textbox', { name: 'Heading' })
    await heading.fill('After preview')
    await heading.blur()
    await expect(page.getByTestId('composer-status')).toHaveText('Unsaved changes')

    const opened = context.waitForEvent('page')
    await page.getByRole('button', { name: 'Preview page' }).click()
    const tab = await opened
    await expect(tab).toHaveURL(new RegExp(`/workspace-preview/${slug}$`))
    await expect(tab.getByRole('heading', { name: 'After preview' })).toBeVisible()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    await tab.close()

    // Translations preview in their own language.
    const french = await page.request.get(`/api/preview?collection=pages&id=${id}&locale=fr`, {
      maxRedirects: 0,
    })
    expect(french.status()).toBe(307)
    expect(french.headers().location).toBe(`/workspace-preview/fr/${slug}`)
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})

test('reusable blocks have no Preview page button', async ({ page }) => {
  await login(page)
  const blocks = await (await page.request.get('/api/blocks?limit=1&depth=0')).json()
  test.skip(!blocks.docs.length, 'No reusable block in the seed')
  await page.goto(`/editor/${blocks.docs[0].id}?collection=blocks`)
  await expect(page.getByRole('heading', { name: /^Reusable block composer/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Preview page' })).toHaveCount(0)
})
