import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// A pasted YouTube or Vimeo address becomes the video's ID and service, and dates use a date
// picker (src/editor/registry/config.tsx, src/editor/DateField.tsx).
test('the composer reads pasted video links and picks dates', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Video ${stamp}`,
      slug: `video-${stamp}`,
      summary: 'Video check.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Video',
            props: {
              id: 'vid',
              heading: 'Our showreel',
              provider: 'vimeo',
              videoId: '',
              title: 'Showreel',
              description: '',
              transcript: '',
              uploadDate: '',
              poster: { image: null, alt: '', decorative: false },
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
    await page.frameLocator('iframe').first().getByText('Our showreel').click()
    const link = page.getByRole('textbox', { name: /^Video link or ID/ })
    await link.fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')
    await link.blur()
    await expect(link).toHaveValue('dQw4w9WgXcQ')
    await expect(page.getByRole('combobox', { name: 'Video service' })).toHaveValue(
      JSON.stringify({ value: 'youtube' }),
    )
    const date = page.getByLabel('Upload date').last()
    await date.fill('2026-12-01')
    await expect(page.getByRole('button', { name: 'Clear' })).toBeVisible()

    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()
    expect(stored.composition.content[0].props).toMatchObject({
      provider: 'youtube',
      videoId: 'dQw4w9WgXcQ',
      uploadDate: '2026-12-01',
    })
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
