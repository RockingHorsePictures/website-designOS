import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// llms.txt and llms-full.txt on Live: built from the release, in each published language, with
// services in full, the questions pages answer and verified facts that can be cited only.
test('answer engines get a map and the full text, in each language', async ({ page }) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const settings = await (await page.request.get('/api/globals/site-settings?depth=0')).json()
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(path, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).doc as { id: number; slug: string }
  }
  const fact = (statement: string, citable: boolean) =>
    create('/api/approved-facts', {
      statement,
      category: 'result',
      sourceNote: `PRIVATE note ${stamp}`,
      verification: 'verified',
      citable,
      publicSource: { title: `Report ${stamp}`, publisher: 'Institute' },
    })
  const cited = await fact(`We audited 120 sites (${stamp}).`, true)
  const hidden = await fact(`Internal-only figure (${stamp}).`, false)
  // A service's own text is rich text (Lexical); questions come from a page's sections.
  const paragraph = (text: string) => ({
    type: 'paragraph',
    version: 1,
    direction: null,
    format: '',
    indent: 0,
    children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
  })
  const service = await create('/api/services', {
    title: `Audits ${stamp}`,
    summary: 'Independent accessibility audits.',
    _status: 'published',
    description: {
      root: {
        type: 'root',
        version: 1,
        direction: null,
        format: '',
        indent: 0,
        children: [paragraph(`We test every page with screen readers (${stamp}).`)],
      },
    },
  })
  const faqPage = await create('/api/pages', {
    title: `Audit questions ${stamp}`,
    slug: `audit-questions-${stamp}`,
    summary: 'Questions about audits.',
    _status: 'published',
    composition: {
      root: { props: {} },
      content: [
        {
          type: 'KeyAnswer',
          props: {
            id: 'k',
            question: `How long does an audit take (${stamp})?`,
            answer: 'Two weeks for most sites.',
            points: [],
            structuredData: true,
          },
        },
      ],
    },
  })
  try {
    const saved = await page.request.post('/api/globals/site-settings', {
      headers,
      data: { languages: ['fr'] },
    })
    expect(saved.ok(), await saved.text()).toBe(true)
    await publishWorkspace(page)
    const read = async (path: string) => {
      const response = await page.request.get(path)
      expect(response.status(), path).toBe(200)
      expect(response.headers()['content-type']).toContain('text/plain')
      return response.text()
    }
    const index = await read('/llms.txt')
    expect(index).toMatch(/^# /)
    expect(index).toMatch(
      new RegExp(`- \\[Audits ${stamp}\\]\\(http[^)]+/services/${service.slug}\\)`),
    )
    expect(index).toMatch(/\[llms-full\.txt\]\(http[^)]+\/llms-full\.txt\)/)
    expect(index).toMatch(/## Languages\n\n- \[Français\]\(http[^)]+\/fr\/llms\.txt\)/)

    const full = await read('/llms-full.txt')
    expect(full).toContain(`### Audits ${stamp}`)
    expect(full).toContain(`We test every page with screen readers (${stamp}).`)
    expect(full).toContain(
      `### How long does an audit take (${stamp})?\n\nTwo weeks for most sites.`,
    )
    expect(full).toContain(
      `- We audited 120 sites (${stamp}). (Source: Report ${stamp}, Institute)`,
    )
    expect(full).not.toContain('Internal-only figure')
    expect(full).not.toContain('PRIVATE')

    // French: the same files under /fr, with French addresses.
    const french = await read('/fr/llms.txt')
    expect(french).toMatch(new RegExp(`\\(http[^)]+/fr/services/${service.slug}\\)`))
    expect(french).toMatch(/## Languages\n\n- \[English\]\(http[^)]+\/llms\.txt\)/)
    expect(await read('/fr/llms-full.txt')).toMatch(/URL: http[^\n]+\/fr\/services\//)
    // A language the site doesn't publish has none.
    expect((await page.request.get('/de/llms.txt')).status()).toBe(404)
  } finally {
    await page.request.post('/api/globals/site-settings', {
      headers,
      data: { languages: settings.languages ?? [] },
    })
    await page.request.delete(`/api/services/${service.id}`, { headers })
    await page.request.delete(`/api/pages/${faqPage.id}`, { headers })
    await page.request.delete(`/api/approved-facts/${cited.id}`, { headers })
    await page.request.delete(`/api/approved-facts/${hidden.id}`, { headers })
    await publishWorkspace(page)
  }
})
