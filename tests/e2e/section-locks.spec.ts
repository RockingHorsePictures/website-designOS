import { expect, test } from '@playwright/test'
import { login, seedEmail } from '../support/auth'

// Section locks (src/cms/protection.ts, src/editor/composer-locks.tsx): a locked section is
// refused by the server whoever saves, read-only in the composer, and listed under Locked content
// with any unlock requests.
const intro = (id: string, heading: string) => ({
  type: 'Intro',
  props: { id, heading, body: '', style: 'plain' },
})
const composition = (...content: ReturnType<typeof intro>[]) => ({ root: { props: {} }, content })

test('a locked section is refused, read-only in the composer and listed under Locked content', async ({
  page,
}) => {
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin }
  const slug = `section-locks-${Date.now()}`
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Section locks ${slug}`,
      slug,
      summary: 'Section lock check.',
      composition: composition(intro('keep', 'Keep me'), intro('free', 'Free to change')),
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id: number = (await created.json()).doc.id
  const protection = `/api/protection?collection=pages&id=${id}&locale=en`
  const current = async () =>
    (await (await page.request.get(protection)).json()) as {
      updatedAt: string
      sections: { name: string; label: string; state: string; by?: string }[]
    }
  const setLock = async (section: string, state: 'locked' | 'default') =>
    page.request.post(protection, {
      headers,
      data: { field: `section:${section}`, state, updatedAt: (await current()).updatedAt },
    })
  const save = async (...content: ReturnType<typeof intro>[]) =>
    page.request.post(`/api/composition/${id}`, {
      headers,
      data: {
        composition: composition(...content),
        updatedAt: (await current()).updatedAt,
        collection: 'pages',
        locale: 'en',
      },
    })
  try {
    expect((await setLock('keep', 'locked')).ok()).toBe(true)
    const info = await current()
    expect(info.sections.find((section) => section.name === 'section:keep')).toMatchObject({
      label: 'Introduction section “Keep me”',
      state: 'locked',
      by: seedEmail(),
    })

    // Every save path is checked on the server: changing or removing it is refused by name…
    const changed = await save(intro('keep', 'Changed'), intro('free', 'Free to change'))
    expect(changed.status()).toBe(423)
    expect((await changed.json()).error).toBe(
      `The Introduction section “Keep me” is locked by ${seedEmail()}. Ask them or an administrator to unlock it in the page composer before changing or removing it.`,
    )
    expect((await save(intro('free', 'Free to change'))).status()).toBe(423)
    // …while the sections around it still change and move.
    const around = await save(intro('free', 'Changed freely'), intro('keep', 'Keep me'))
    expect(around.ok(), await around.text()).toBe(true)

    // The composer: the locked section says so and can't be edited.
    await page.goto(`/editor/${id}`)
    await expect(page.getByRole('heading', { name: /^Page composer/ })).toBeVisible()
    const preview = page.frameLocator('iframe').first()
    const lock = page.getByRole('group', { name: 'Section lock' })
    const heading = page.getByRole('textbox', { name: /^heading$/i })
    await preview.getByRole('heading', { name: 'Keep me' }).click()
    await expect(lock).toContainText(`Locked by ${seedEmail()}`)
    await expect(heading).toHaveCount(0)
    await preview.getByRole('heading', { name: 'Changed freely' }).click()
    await expect(heading).toBeEditable()

    // Lock and unlock from the composer, without reloading.
    await lock.getByRole('button', { name: 'Lock this section' }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Section locked.')
    await expect(heading).toHaveCount(0)
    await preview.getByRole('heading', { name: 'Keep me' }).click()
    await lock.getByRole('button', { name: 'Unlock this section' }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Section unlocked.')
    await expect(heading).toBeEditable()
    await heading.fill('Edited after unlocking')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')

    // Locked content lists it, with a request to unlock it.
    const asked = await page.request.post(protection, {
      headers,
      data: { request: 'section:free' },
    })
    expect(asked.ok(), await asked.text()).toBe(true)
    await page.goto('/admin/locked')
    const record = page.getByRole('region', { name: new RegExp(`Section locks ${slug}`) })
    await expect(record).toContainText('Introduction section “Changed freely” locked by')
    await expect(record).toContainText(`Unlock asked for by ${seedEmail()}`)
    await expect(page.getByText(/unlock requests? (is|are) waiting/)).toBeVisible()
    await expect(record.getByRole('link', { name: 'Open in the composer' })).toHaveAttribute(
      'href',
      `/editor/${id}`,
    )

    // The page's Approvals & locks lists it too, with Unlock.
    await page.goto(`/admin/collections/pages/${id}`)
    await page.getByText('Approvals & locks', { exact: true }).click()
    const sections = page.getByRole('group', { name: 'Locked sections' })
    await expect(sections).toContainText('Introduction section “Changed freely”')
    await sections.getByRole('button', { name: 'Unlock' }).click()
    await expect(
      page.getByText('The Introduction section “Changed freely” is unlocked.'),
    ).toBeVisible()
    await expect(sections).toHaveCount(0)
  } finally {
    for (const section of ['keep', 'free']) await setLock(section, 'default').catch(() => {})
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
