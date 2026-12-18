import { expect, test, type Page } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace, resetFormLimits } from '../support/helpers'

// Hostile text through every way content reaches HTML: Markdown fields, rich text, the page's
// title and summary (meta tags and JSON-LD), FAQ structured data, form labels, and an enquiry read
// in the admin. It must arrive as text, never as markup, and dangerous addresses are refused on
// save or dropped when shown. (Content Security Policy would stop much of this too; these checks
// look at the HTML itself, so they hold without it.)
const payload =
  `<img src=x onerror="window.__xss=1"><script>window.__xss=1</script></script>` +
  `<svg onload="window.__xss=1">"'><iframe src="javascript:window.__xss=1"></iframe>`
// What the raw HTML must never contain, in any form a browser would run.
const live = [
  /<img src=x onerror/i,
  /<script>window\.__xss/i,
  /<svg onload/i,
  /<iframe src="javascript/i,
]

// How a string reads inside JSON (quotes escaped).
const encoded = (value: string) => JSON.stringify(value).slice(1, -1)

async function expectInert(page: Page, path: string) {
  const dialogs: string[] = []
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message())
    await dialog.dismiss()
  })
  const response = await page.goto(path)
  expect(response?.ok(), path).toBe(true)
  const html = await response!.text()
  for (const pattern of live) expect(html, `${path}: ${pattern}`).not.toMatch(pattern)
  const found = await page.evaluate(() => {
    const dangerous: string[] = []
    for (const el of document.querySelectorAll('*'))
      for (const attr of el.attributes) {
        const name = attr.name.toLowerCase()
        const value = attr.value.toLowerCase()
        if (name.startsWith('on') && value.includes('__xss'))
          dangerous.push(`${el.tagName} ${name}`)
        if (
          ['href', 'src', 'action', 'formaction', 'srcdoc', 'data'].includes(name) &&
          /^\s*javascript:/.test(value)
        )
          dangerous.push(`${el.tagName} ${name}=${value}`)
      }
    const scripts = [...document.querySelectorAll('script')]
    for (const script of scripts)
      if (script.type !== 'application/ld+json' && script.textContent?.includes('window.__xss=1'))
        dangerous.push('a script runs the payload')
    const ldJSON = scripts
      .filter((s) => s.type === 'application/ld+json')
      .map((s) => {
        try {
          return {
            ok: true,
            raw: s.textContent || '',
            data: JSON.stringify(JSON.parse(s.textContent || '')),
          }
        } catch {
          return { ok: false, raw: s.textContent || '', data: '' }
        }
      })
    return {
      dangerous,
      ran: (window as unknown as { __xss?: number }).__xss,
      text: document.body.innerText,
      ldJSON,
    }
  })
  expect(found.dangerous, path).toEqual([])
  expect(found.ran, path).toBeUndefined()
  expect(dialogs, path).toEqual([])
  // Every block of structured data still parses, and none can close its script element.
  for (const block of found.ldJSON) {
    expect(block.ok, `${path}: JSON-LD parses`).toBe(true)
    expect(block.raw, `${path}: JSON-LD has no raw <`).not.toContain('<')
  }
  return found
}

test('hostile text is shown as text everywhere, and unsafe addresses are refused', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const made: [string, number][] = []
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    const { doc } = await response.json()
    made.push([path, doc.id])
    return doc
  }
  const pageData = (slug: string, content: unknown[]) => ({
    title: `XSS ${stamp}`,
    slug,
    summary: `Summary ${payload}`,
    _status: 'published',
    composition: { root: { props: {} }, content },
  })

  try {
    // Unsafe addresses never get stored.
    for (const [label, section] of [
      [
        'a javascript: embed',
        {
          type: 'Embed',
          props: {
            id: 'e',
            title: 'x',
            url: 'javascript:window.__xss=1',
            aspect: '16:9',
            caption: '',
          },
        },
      ],
      [
        'an embed from an unlisted host',
        {
          type: 'Embed',
          props: {
            id: 'e',
            title: 'x',
            url: 'https://evil.example/embed/x',
            aspect: '16:9',
            caption: '',
          },
        },
      ],
      [
        'a javascript: call-to-action link',
        {
          type: 'CallToAction',
          props: {
            id: 'c',
            heading: 'x',
            body: '',
            label: 'Go',
            href: 'javascript:window.__xss=1',
          },
        },
      ],
      [
        'a data: call-to-action link',
        {
          type: 'CallToAction',
          props: {
            id: 'c',
            heading: 'x',
            body: '',
            label: 'Go',
            href: 'data:text/html,<script>alert(1)</script>',
          },
        },
      ],
      [
        'markup in a video ID',
        {
          type: 'Video',
          props: {
            id: 'v',
            heading: '',
            provider: 'youtube',
            videoId: '"><script>',
            title: '',
            description: '',
            transcript: '',
            uploadDate: '',
            poster: { image: null, alt: '', decorative: false },
          },
        },
      ],
    ] as const) {
      const refused = await page.request.post('/api/pages', {
        headers,
        data: pageData(`xss-refused-${stamp}`, [section]),
      })
      expect(refused.status(), label).toBe(400)
    }

    const form = await create('/api/forms', {
      title: `XSS form ${stamp}`,
      fields: [{ label: `Name ${payload}`.slice(0, 280), type: 'text' }],
    })
    const slug = `xss-${stamp}`
    const xssPage = await create(
      '/api/pages',
      pageData(slug, [
        {
          type: 'Text',
          props: {
            id: 'text',
            heading: `Heading ${payload}`,
            body: `Body ${payload}\n\n[a javascript link](javascript:window.__xss=1) and [a data link](data:text/html,x)\n\n**Bold ${payload}**`,
            width: 'narrow',
          },
        },
        {
          type: 'FAQ',
          props: {
            id: 'faq',
            heading: 'Questions',
            items: [{ question: `Question ${payload}`.slice(0, 290), answer: `Answer ${payload}` }],
            structuredData: true,
          },
        },
        {
          type: 'Form',
          props: { id: 'form', heading: `Form ${payload}`, body: '', formId: form.id },
        },
      ]),
    )
    const block = { format: '', indent: 0, version: 1, direction: 'ltr' as const }
    const text = (value: string) => ({
      type: 'text',
      text: value,
      format: 0,
      detail: 0,
      mode: 'normal',
      style: '',
      version: 1,
    })
    const post = await create('/api/posts', {
      title: `XSS post ${stamp}`,
      slug: `xss-post-${stamp}`,
      summary: `Post summary ${payload}`,
      date: '2099-01-01T00:00:00.000Z',
      body: {
        root: {
          ...block,
          type: 'root',
          children: [
            { ...block, type: 'paragraph', textFormat: 0, children: [text(`Rich ${payload}`)] },
            {
              ...block,
              type: 'paragraph',
              textFormat: 0,
              children: [
                {
                  ...block,
                  type: 'link',
                  version: 3,
                  fields: { linkType: 'custom', url: 'javascript:window.__xss=1', newTab: false },
                  children: [text('a rich-text javascript link')],
                },
              ],
            },
          ],
        },
      },
    })
    // A draft with unsafe links, as an editor sees it before publishing: the links are dropped.
    const draft = await expectInert(page, `/workspace-preview/${slug}`)
    expect(draft.text).toContain('a javascript link')
    await expect(page.getByRole('link', { name: 'a javascript link' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'a data link' })).toHaveCount(0)
    // And it cannot be saved to Preview until they are fixed.
    const state = await (await page.request.get('/api/publication')).json()
    const blocked = await page.request.post('/api/publication', {
      headers,
      data: { action: 'preview', expected: state.preview },
    })
    expect(blocked.status()).toBe(400)
    expect(await blocked.text()).toContain('a link has an unsafe URL')
    const fixed = await page.request.patch(`/api/pages/${xssPage.id}`, {
      headers,
      data: {
        composition: {
          ...xssPage.composition,
          content: xssPage.composition.content.map(
            (section: { type: string; props: Record<string, unknown> }) =>
              section.type === 'Text'
                ? {
                    ...section,
                    props: {
                      ...section.props,
                      body: String(section.props.body).replace(
                        /\[(a (?:javascript|data) link)\]\([^)]*\)/g,
                        '$1',
                      ),
                    },
                  }
                : section,
          ),
        },
      },
    })
    expect(fixed.ok(), await fixed.text()).toBe(true)
    await publishWorkspace(page)

    const shown = await expectInert(page, `/${slug}`)
    // The payload arrived, as text.
    expect(shown.text).toContain(`Heading ${payload}`)
    expect(shown.text).toContain(`Body ${payload}`)
    expect(shown.text).toContain('a javascript link')
    await expect(page.getByRole('link', { name: 'a javascript link' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'a data link' })).toHaveCount(0)
    expect(
      shown.ldJSON.some((b) => b.data.includes(encoded(`Question ${payload}`.slice(0, 290)))),
    ).toBe(true)
    expect(await page.locator('meta[name="description"]').getAttribute('content')).toContain(
      payload,
    )
    await expect(page.getByLabel(`Name ${payload}`.slice(0, 280))).toBeVisible()

    const article = await expectInert(page, `/blog/${post.slug}`)
    expect(article.text).toContain(`Rich ${payload}`)
    expect(article.text).toContain('a rich-text javascript link')
    await expect(page.getByRole('link', { name: 'a rich-text javascript link' })).toHaveCount(0)
    expect(article.ldJSON.some((b) => b.data.includes(encoded(`XSS post ${stamp}`)))).toBe(true)

    // An enquiry carrying the payload, read in the admin.
    await resetFormLimits()
    const email = `xss-${stamp}@example.test`
    const sent = await page.request.post('/api/forms/contact', {
      headers: { Accept: 'application/json' },
      data: {
        name: `Visitor ${payload}`.slice(0, 200),
        email,
        message: `Message ${payload}`,
        page: '/',
      },
    })
    expect(sent.ok(), await sent.text()).toBe(true)
    const stored = await (
      await page.request.get(`/api/form-submissions?where[email][equals]=${email}&depth=0`)
    ).json()
    const enquiry = stored.docs[0]
    made.push(['/api/form-submissions', enquiry.id])
    await expectInert(page, '/admin/collections/form-submissions')
    const opened = await expectInert(page, `/admin/collections/form-submissions/${enquiry.id}`)
    expect(
      opened.text +
        (await page
          .locator('input, textarea')
          .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).join('\n'))),
    ).toContain(`Message ${payload}`)
    await expectInert(page, '/admin')
  } finally {
    for (const [path, id] of made.reverse()) await page.request.delete(`${path}/${id}`, { headers })
    await publishWorkspace(page)
  }
})
