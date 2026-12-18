import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// Formatting and inline editing in the composer (src/editor/MarkdownField.tsx): a toolbar writes
// the Markdown the site renders, links come from the link picker, and headings can be edited on
// the page itself.
test('the composer formats text and edits headings in place', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Rich text ${stamp}`,
      slug: `rich-text-${stamp}`,
      summary: 'Rich text check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Text',
            props: {
              id: 'txt',
              heading: 'Old heading',
              body: 'We build websites\nFast\nAccessible',
              width: 'narrow',
              anchor: 'about',
            },
          },
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/editor/${id}`)
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toBeVisible()
    const preview = page.frameLocator('iframe').first()
    await preview.getByText('We build websites').click()
    const text = page.getByRole('textbox', { name: 'Text', exact: true })
    const toolbar = page.getByRole('toolbar', { name: 'Format Text' })

    // Bold: select "build" and press the button; the canvas shows it in bold.
    await text.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 8))
    await toolbar.getByRole('button', { name: 'Bold' }).click()
    await expect(text).toHaveValue('We **build** websites\nFast\nAccessible')
    await expect(preview.locator('strong', { hasText: 'build' })).toBeVisible()

    // A bulleted list from the last two lines.
    await text.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(22, el.value.length))
    await toolbar.getByRole('button', { name: 'Bulleted list' }).click()
    await expect(text).toHaveValue('We **build** websites\n\n- Fast\n- Accessible')
    await expect(preview.locator('li', { hasText: 'Accessible' })).toBeVisible()

    // A link from the link picker, around the selected word.
    await text.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(13, 21))
    await toolbar.getByRole('button', { name: 'Link' }).click()
    const dialog = page.getByRole('dialog', { name: 'Choose a link destination' })
    await dialog
      .getByRole('region', { name: 'On this page' })
      .getByRole('button', { name: /#about/ })
      .click()
    await expect(text).toHaveValue('We **build** [websites](#about)\n\n- Fast\n- Accessible')

    // The heading, edited on the page itself.
    const inline = preview.locator('h2 [contenteditable]').first()
    await inline.click()
    await expect(inline).toHaveAttribute('contenteditable', 'plaintext-only')
    await inline.press('ControlOrMeta+a')
    await inline.pressSequentially('New heading')
    await expect(page.getByRole('textbox', { name: 'Heading', exact: true })).toHaveValue(
      'New heading',
    )

    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()
    expect(stored.composition.content[0].props).toMatchObject({
      heading: 'New heading',
      body: 'We **build** [websites](#about)\n\n- Fast\n- Accessible',
    })

    // A locked section's heading can't be edited in place, and its text has no toolbar.
    await page.getByRole('button', { name: 'Lock this section' }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Section locked.')
    // A locked section's heading is plain text on the page.
    await expect(preview.locator('h2 [contenteditable]')).toHaveCount(0)
    await expect(preview.locator('h2', { hasText: 'New heading' })).toBeVisible()
    await expect(page.getByRole('toolbar', { name: 'Format Text' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Unlock this section' }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Section unlocked.')
    await expect(preview.locator('h2 [contenteditable]')).toHaveCount(1)
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
