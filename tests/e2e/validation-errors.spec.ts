import { expect, test } from '@playwright/test'
import { login } from '../support/auth'

// A setting that can't be saved is named by its section and field, in the composer and from the
// API (src/editor/registry/issues.ts).
const video = (videoId: string) => ({
  type: 'Video',
  props: {
    id: 'vid',
    heading: 'Our showreel',
    provider: 'vimeo',
    videoId,
    title: 'Showreel',
    description: '',
    transcript: '',
    uploadDate: '',
    poster: { image: null, alt: '', decorative: false },
  },
})

test('validation errors name the section and field', async ({ page }) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const page_ = (videoId: string) => ({
    title: `Errors ${stamp}`,
    slug: `errors-${stamp}`,
    summary: 'Validation check.',
    composition: { root: { props: {} }, content: [video(videoId)] },
  })
  const refused = await page.request.post('/api/pages', { headers, data: page_('not an id!') })
  expect(refused.status()).toBe(400)
  expect(await refused.text()).toContain(
    'Video section “Our showreel” › Video id: Enter the video ID only.',
  )
  const created = await page.request.post('/api/pages', { headers, data: page_('') })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  try {
    await page.goto(`/editor/${id}`)
    await page.frameLocator('iframe').first().getByText('Our showreel').click()
    const link = page.getByRole('textbox', { name: /^Video link or ID/ })
    await link.fill('not an id!')
    await link.blur()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText(
      'Not saved. Video section “Our showreel” › Video link or ID (paste the YouTube or Vimeo address): Enter the video ID only.',
    )
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
