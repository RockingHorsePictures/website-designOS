import { test, expect } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Small page details from the 1.0 roadmap (Phase 5, smaller fixes): one `contact` anchor however
// many contact sections a page has; no empty headings; Markdown italics and link edge cases; the
// title template, base address and theme colour in the head.
test('pages have unique anchors, no empty headings, careful Markdown and a complete head', async ({
  page,
}) => {
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const settings = await (await page.request.get('/api/globals/site-settings')).json()
  const theme = await (await page.request.get('/api/globals/theme')).json()
  const slug = `basics-${Date.now()}`
  const contact = (id: string, heading: string) => ({
    type: 'Contact',
    props: {
      id,
      heading,
      body: '',
      showDetails: false,
      submitLabel: 'Send',
      successMessage: 'Thanks.',
      form: true,
    },
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: 'Basics check',
      slug,
      summary: 'Page basics check.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Text',
            props: {
              id: 'blank',
              heading: '   ',
              body: [
                'Keep snake_case_name and 2 * 3 * 4 as written, but *this* and _that_ are italic.',
                'See [Foo](https://en.wikipedia.org/wiki/Foo_(bar)) and [**the top**](#contact "Contact").',
              ].join('\n\n'),
              width: 'narrow',
            },
          },
          contact('first', 'Write to us'),
          contact('second', 'Or here'),
        ],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const id = (await created.json()).doc.id as number
  try {
    await publishWorkspace(page)
    const visitor = await (await page.context().browser()!.newContext()).newPage()
    await visitor.goto(`/${slug}`)
    const main = visitor.locator('main')
    await expect(main.getByRole('heading', { name: 'Write to us' })).toBeVisible()

    // One `contact` anchor, on the first contact section; no ID appears twice.
    await expect(visitor.locator('#contact')).toHaveCount(1)
    await expect(visitor.locator('#contact')).toContainText('Write to us')
    const duplicates = await visitor.evaluate(() => {
      const seen = new Map<string, number>()
      for (const el of document.querySelectorAll('[id]'))
        seen.set(el.id, (seen.get(el.id) || 0) + 1)
      return [...seen].filter(([, n]) => n > 1).map(([key]) => key)
    })
    expect(duplicates).toEqual([])

    // No empty headings.
    const empty = await main
      .locator('h1, h2, h3, h4, h5, h6')
      .evaluateAll((all) => all.filter((h) => !h.textContent?.trim()).length)
    expect(empty).toBe(0)

    // Markdown: italics only where meant, and addresses with brackets kept whole.
    const text = main.locator('.section-text')
    await expect(text.locator('em')).toHaveText(['this', 'that'])
    await expect(text).toContainText('snake_case_name and 2 * 3 * 4')
    await expect(text.getByRole('link', { name: 'Foo' })).toHaveAttribute(
      'href',
      'https://en.wikipedia.org/wiki/Foo_(bar)',
    )
    await expect(text.getByRole('link', { name: 'the top' }).locator('strong')).toHaveText(
      'the top',
    )

    // The head: complete titles are not repeated, others get the company; theme colour; base.
    await expect(visitor).toHaveTitle(`Basics check | ${settings.companyName}`)
    await expect(visitor.locator('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      theme.canvas || '#ffffff',
    )
    await expect(visitor.locator('meta[name="viewport"]')).toHaveAttribute(
      'content',
      /width=device-width, initial-scale=1/,
    )
    await expect(visitor.locator('meta[name="color-scheme"]')).toHaveAttribute(
      'content',
      /light|dark/,
    )
    await visitor.goto('/search?q=basics')
    await expect(visitor).toHaveTitle(`Search | ${settings.companyName}`)
    await visitor.goto(`/no-such-page-${Date.now()}`)
    await expect(visitor).toHaveTitle(new RegExp(` \\| ${settings.companyName}$`))
    await visitor.context().close()
  } finally {
    await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
