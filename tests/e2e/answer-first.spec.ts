import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Answer-first patterns on Live: the direct answer first, a summary, and a comparison as a real
// table (column and row headers, a caption), with the key answer in the page's FAQPage.
test('pages can lead with a key answer, summarise, and compare in a table', async ({ page }) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const response = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Plans ${stamp}`,
      slug: `plans-${stamp}`,
      summary: 'Our plans compared.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'KeyAnswer',
            props: {
              id: 'answer',
              question: 'Which plan should I choose?',
              answer: 'Choose Basic for one site and Pro for several.',
              points: [{ text: 'Both include hosting' }],
              structuredData: true,
            },
          },
          {
            type: 'Summary',
            props: {
              id: 'summary',
              heading: 'In short',
              points: [{ text: 'Pro adds phone support' }],
            },
          },
          {
            type: 'Comparison',
            props: {
              id: 'compare',
              heading: 'Plans compared',
              intro: '',
              caption: 'Basic and Pro plans',
              columns: [{ label: 'Basic' }, { label: 'Pro' }],
              rows: [
                { label: 'Sites', cells: [{ value: '1' }, { value: 'Up to 10' }] },
                { label: 'Support', cells: [{ value: 'Email' }, { value: 'Phone and email' }] },
              ],
            },
          },
        ],
      },
    },
  })
  expect(response.ok(), await response.text()).toBe(true)
  const doc = (await response.json()).doc as { id: number }
  try {
    await publishWorkspace(page)
    await page.goto(`/plans-${stamp}`)
    const answer = page.locator('.section-key-answer')
    await expect(answer.getByRole('heading', { level: 2 })).toHaveText(
      'Which plan should I choose?',
    )
    await expect(answer.locator('.key-answer')).toHaveText(
      'Choose Basic for one site and Pro for several.',
    )
    await expect(page.locator('.section-summary li')).toHaveText(['Pro adds phone support'])
    const table = page.getByRole('table', { name: 'Basic and Pro plans' })
    await expect(table.getByRole('columnheader')).toHaveText(['Basic', 'Pro'])
    await expect(table.getByRole('rowheader')).toHaveText(['Sites', 'Support'])
    await expect(table.getByRole('row', { name: /Support/ }).getByRole('cell')).toHaveText([
      'Email',
      'Phone and email',
    ])
    const graph = (await page.locator('script[type="application/ld+json"]').allTextContents())
      .map((text) => JSON.parse(text) as { '@graph'?: Record<string, unknown>[] })
      .flatMap((schema) => schema['@graph'] ?? [])
    expect(graph.find((n) => n['@type'] === 'FAQPage')?.mainEntity).toEqual([
      {
        '@type': 'Question',
        name: 'Which plan should I choose?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Choose Basic for one site and Pro for several.',
        },
      },
    ])
  } finally {
    await page.request.delete(`/api/pages/${doc.id}`, { headers })
    await publishWorkspace(page)
  }
})

// A comparison's values sit in a list inside each row: the composer edits them in place.
test('the composer edits a comparison table’s rows and values', async ({ page }, testInfo) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const response = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Compare ${stamp}`,
      slug: `compare-${stamp}`,
      summary: 'A table to edit.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Comparison',
            props: {
              id: 'compare',
              heading: 'Plans compared',
              intro: '',
              caption: 'Plans',
              columns: [{ label: 'Basic' }, { label: 'Pro' }],
              rows: [{ label: 'Support', cells: [{ value: 'Email' }, { value: 'Phone' }] }],
            },
          },
        ],
      },
    },
  })
  const { id } = (await response.json()).doc as { id: number }
  try {
    await page.goto(`/editor/${id}`)
    await page
      .frameLocator('iframe')
      .first()
      .getByRole('heading', { name: 'Plans compared' })
      .click()
    // Puck's list items open from their summary line.
    const item = (name: string) =>
      page
        .locator('[class*="ArrayFieldItem-summary"]:visible')
        .filter({ hasText: new RegExp(`^${name}`) })
        .first()
    await item('Support').click()
    await item('Phone').click()
    const value = page.getByRole('textbox', { name: 'Value' })
    await value.fill('Phone and email')
    await page.screenshot({ path: testInfo.outputPath('comparison-fields.png') })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByTestId('composer-status')).toHaveText('Saved.')
    const stored = await (await page.request.get(`/api/pages/${id}?draft=true&depth=0`)).json()
    expect(stored.composition.content[0].props.rows[0].cells).toEqual([
      { value: 'Email' },
      { value: 'Phone and email' },
    ])
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
  }
})
