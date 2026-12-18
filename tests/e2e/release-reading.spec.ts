import { expect, test, type Browser } from '@playwright/test'
import pg from 'pg'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Reading what is on Live never takes the site down (src/lib/release-format.ts and
// readComposition): a release in a newer format with the same shape is served as this one, a
// section whose saved props no longer fit is left out while the rest of the page shows, and a
// release this code can't read at all shows no published content rather than a server error.
// The test saves crafted releases directly and puts each on Live with Restore, as a release
// made by other code would arrive.
test('a newer, partly invalid or unreadable Live release never takes the site down', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000)
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const slug = `reading-${stamp}`
  const text = (id: string, heading: string) => ({
    type: 'Text',
    props: { id, heading, body: `${heading} body.`, width: 'narrow' },
  })
  const created = await page.request.post('/api/pages', {
    headers,
    data: {
      title: `Reading ${stamp}`,
      slug,
      summary: 'Release reading test.',
      _status: 'published',
      composition: {
        root: { props: {} },
        content: [text('kept', 'Kept section'), text('broken', 'Broken section')],
      },
    },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const pageID = (await created.json()).doc.id
  await publishWorkspace(page)
  const publication = async () =>
    (await (await page.request.get('/api/publication')).json()) as { live: number }
  const original = (await publication()).live
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const crafted: number[] = []
  try {
    const { rows } = await db.query('SELECT * FROM site_releases WHERE id = $1', [original])
    const release = rows[0] as Record<string, unknown> & { snapshot: Record<string, unknown> }
    const format = Number(release.format_version)
    const copied = Object.keys(release).filter(
      (c) => !['id', 'label', 'snapshot', 'format_version', 'created_at', 'updated_at'].includes(c),
    )
    const save = async (label: string, formatVersion: number, snapshot: unknown) => {
      const columns = ['label', 'format_version', 'snapshot', ...copied]
      const values = [
        label,
        formatVersion,
        JSON.stringify(snapshot),
        ...copied.map((c) => release[c]),
      ]
      const inserted = await db.query(
        `INSERT INTO site_releases (${columns.map((c) => `"${c}"`).join(', ')})
         VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        values,
      )
      crafted.push(inserted.rows[0].id)
      return inserted.rows[0].id as number
    }
    const goLive = async (id: number) => {
      const restored = await page.request.post('/api/publication', {
        headers,
        data: { action: 'restore', expected: (await publication()).live, release: id },
      })
      expect(restored.ok(), await restored.text()).toBe(true)
    }
    const visit = async (b: Browser, path: string) => {
      const visitor = await b.newPage()
      try {
        const response = await visitor.goto(path)
        return { status: response!.status(), html: await visitor.content() }
      } finally {
        await visitor.close()
      }
    }

    // A newer format with the same shape is served as this one.
    await goLive(await save(`Newer format ${stamp}`, format + 1, release.snapshot))
    let shown = await visit(browser, `/${slug}`)
    expect(shown.status).toBe(200)
    expect(shown.html).toContain('Kept section')
    expect(shown.html).toContain('Broken section')

    // One section's saved props no longer fit: the page shows without it.
    const broken = structuredClone(release.snapshot) as {
      collections: { pages: { slug: string; composition: { content: { props: object }[] } }[] }
    }
    const saved = broken.collections.pages.find((p) => p.slug === slug)!
    saved.composition.content[1].props = { id: 'broken', heading: 42, width: 'enormous' }
    await goLive(await save(`Invalid section ${stamp}`, format, broken))
    shown = await visit(browser, `/${slug}`)
    expect(shown.status).toBe(200)
    expect(shown.html).toContain('Kept section')
    expect(shown.html).not.toContain('Broken section')

    // Unreadable: no published content, and no server error.
    await goLive(await save(`Unreadable ${stamp}`, format + 1, { pages: 'not a release' }))
    for (const path of ['/', `/${slug}`, '/sitemap.xml', '/llms.txt']) {
      const answer = await visit(browser, path)
      expect(answer.status, path).toBeLessThan(500)
      expect(answer.html, path).not.toContain('Kept section')
    }
  } finally {
    const live = (await publication()).live
    if (live !== original)
      await page.request.post('/api/publication', {
        headers,
        data: { action: 'restore', expected: live, release: original },
      })
    if (crafted.length) await db.query('DELETE FROM site_releases WHERE id = ANY($1)', [crafted])
    await db.end()
    await page.request.delete(`/api/pages/${pageID}`, { headers })
  }
})
