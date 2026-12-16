import { expect, test } from '@playwright/test'
import { login } from './auth'

const intro = (id: string, heading: string) => ({
  type: 'Intro',
  props: { id, heading, body: '', style: 'plain' },
})
const composition = (...content: ReturnType<typeof intro>[]) => ({ root: { props: {} }, content })

// Page settings and the composer edit different parts of a page. Saving Page settings that were
// opened before a composer save must not put the older sections back.
test('saving Page settings keeps sections saved in the composer meanwhile', async ({ page }) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers: { Origin: origin },
    data: {
      title: `Settings ${stamp}`,
      slug: `settings-${stamp}`,
      summary: 'Settings test.',
      composition: composition(intro('a', 'First version')),
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const { doc } = await created.json()
  try {
    // Page settings open in one tab…
    await page.goto(`/admin/collections/pages/${doc.id}`)
    await expect(page.getByText('First version')).toBeVisible()
    // …while the composer saves new sections in another.
    const current = await (await page.request.get(`/api/pages/${doc.id}?draft=true&depth=0`)).json()
    const saved = await page.request.post(`/api/composition/${doc.id}`, {
      headers: { Origin: origin },
      data: {
        composition: composition(intro('a', 'First version'), intro('b', 'Added in the composer')),
        updatedAt: current.updatedAt,
        collection: 'pages',
        locale: 'en',
      },
    })
    expect(saved.ok(), await saved.text()).toBe(true)

    await page.locator('#field-title').fill(`Settings ${stamp} renamed`)
    await page.getByRole('button', { name: 'Save Draft', exact: false }).click()
    const latest = async () =>
      (await page.request.get(`/api/pages/${doc.id}?draft=true&depth=0`)).json()
    await expect.poll(async () => (await latest()).title).toBe(`Settings ${stamp} renamed`)
    const after = await latest()
    expect(
      after.composition.content.map((s: { props: { heading: string } }) => s.props.heading),
    ).toEqual(['First version', 'Added in the composer'])
  } finally {
    await page.request.delete(`/api/pages/${doc.id}`, { headers: { Origin: origin } })
  }
})

// Someone saves the page elsewhere while it is open in the composer: saving offers to keep mine
// or load theirs instead of losing work, and a browser backup survives closing the tab.
test('a composer save after someone else saved offers keep mine or load theirs', async ({
  page,
}) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const stamp = Date.now()
  const created = await page.request.post('/api/pages', {
    headers: { Origin: origin },
    data: {
      title: `Conflict ${stamp}`,
      slug: `conflict-${stamp}`,
      summary: 'Conflict test.',
      composition: composition(intro('a', 'Original')),
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const { doc } = await created.json()
  const stored = async () =>
    (await (await page.request.get(`/api/pages/${doc.id}?draft=true&depth=0`)).json()) as {
      updatedAt: string
      composition: { content: { props: { heading: string } }[] }
    }
  const elsewhere = async (heading: string) => {
    const res = await page.request.post(`/api/composition/${doc.id}`, {
      headers: { Origin: origin },
      data: {
        composition: composition(intro('a', heading)),
        updatedAt: (await stored()).updatedAt,
        collection: 'pages',
        locale: 'en',
      },
    })
    expect(res.ok(), await res.text()).toBe(true)
  }
  const status = page.getByTestId('composer-status')
  const preview = page.frameLocator('iframe').first()
  const edit = async (from: string, to: string) => {
    await preview.getByRole('heading', { name: from }).click()
    await page.getByRole('textbox', { name: /^heading$/i }).fill(to)
    await expect(status).toHaveText('Unsaved changes')
  }
  const save = () => page.getByRole('button', { name: 'Save draft', exact: true }).click()
  const conflict = page.getByRole('alert', { name: 'Someone else saved this' })
  // Leaving with unsaved changes asks first; the test leaves.
  page.on('dialog', (dialog) => void dialog.accept())
  try {
    await page.goto(`/editor/${doc.id}`)
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toBeVisible()
    await expect(status).not.toHaveText('Unsaved changes')
    await expect(page.getByRole('alert', { name: 'Unsaved changes found' })).toHaveCount(0)

    // Keep mine: saves over the newer version, without reloading.
    await edit('Original', 'Mine')
    await elsewhere('Theirs')
    await save()
    await expect(conflict).toBeVisible()
    await expect(status).toHaveText('Not saved: someone else saved a newer version.')
    await conflict.getByRole('button', { name: 'Keep mine (replace theirs)' }).click()
    await expect(status).toHaveText('Draft saved.')
    await expect(conflict).toHaveCount(0)
    expect((await stored()).composition.content[0].props.heading).toBe('Mine')

    // The browser backup survives closing the composer; restored changes still check for a
    // newer version, and Load theirs replaces them.
    await edit('Mine', 'Mine again')
    await elsewhere('Theirs again')
    await page.reload()
    const found = page.getByRole('alert', { name: 'Unsaved changes found' })
    await expect(found).toBeVisible()
    await expect(preview.getByRole('heading', { name: 'Theirs again' })).toBeVisible()
    await found.getByRole('button', { name: 'Restore my changes' }).click()
    await expect(preview.getByRole('heading', { name: 'Mine again' })).toBeVisible()
    await expect(status).toHaveText('Unsaved changes')
    await save()
    await conflict.getByRole('button', { name: 'Load theirs (discard mine)' }).click()
    await expect(preview.getByRole('heading', { name: 'Theirs again' })).toBeVisible()
    await expect(status).toHaveText('Loaded their version. Your changes were discarded.')
    expect((await stored()).composition.content[0].props.heading).toBe('Theirs again')

    // Saving from their version works, and leaves no backup behind.
    await edit('Theirs again', 'Final')
    await save()
    await expect(status).toHaveText('Draft saved.')
    await page.reload()
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toBeVisible()
    await expect(page.getByRole('alert', { name: 'Unsaved changes found' })).toHaveCount(0)
    expect((await stored()).composition.content[0].props.heading).toBe('Final')
  } finally {
    await page.request.delete(`/api/pages/${doc.id}`, { headers: { Origin: origin } })
  }
})
