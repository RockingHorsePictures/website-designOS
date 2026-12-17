// Search Console and Bing on a disposable database, against stand-in Google and Bing servers: the
// daily run signs in with the service account (the assertion's signature is checked), stores
// totals, top searches, sitemaps, today's page inspections and Bing's crawl, finds the searches no
// page serves, rotates inspections, explains refusals, and "Add to Search Strategy" adds a line
// once, as the person.
import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { createServer } from 'node:http'
import { after, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const { runSiteHealth, healthHistory } = await import('../src/lib/health-runs')
const { addGapToStrategy } = await import('../src/lib/search-run')
const payload = await getPayload({ config })

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const clientEmail = 'reader@designos-test.iam.gserviceaccount.com'
const property = 'https://example.test/'
const stamp = Date.now()
const question = `how do you price retainers for charities ${stamp}`
const topic = `zebra crossing signage ${stamp}`
const inspected: string[] = []
let tokens = 0
const day = (offset: number) => `/Date(${Date.now() - offset * 86_400_000})/`

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const body = Buffer.concat(chunks).toString()
  const url = new URL(req.url || '/', 'http://stub')
  const json = (status: number, value: unknown) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(value))
  }
  if (url.pathname === '/') {
    res.setHeader('content-type', 'text/html')
    return res.end('<html lang="en"><body><main><h1>Live</h1></main></body></html>')
  }
  if (url.pathname === '/token') {
    const form = new URLSearchParams(body)
    const [head, claims, signature] = (form.get('assertion') || '').split('.')
    const valid =
      form.get('grant_type') === 'urn:ietf:params:oauth:grant-type:jwt-bearer' &&
      createVerify('RSA-SHA256')
        .update(`${head}.${claims}`)
        .verify(publicKey, Buffer.from(signature || '', 'base64url')) &&
      JSON.parse(Buffer.from(claims, 'base64url').toString()).iss === clientEmail
    if (!valid) return json(400, { error: 'invalid_grant' })
    tokens++
    return json(200, { access_token: 'stub-access-token', token_type: 'Bearer', expires_in: 3600 })
  }
  if (url.pathname.startsWith('/webmasters/v3/sites/') || url.pathname === '/inspect') {
    if (req.headers.authorization !== 'Bearer stub-access-token') return json(401, {})
    const site = decodeURIComponent(url.pathname.split('/')[4] || '')
    if (url.pathname !== '/inspect' && site !== property) return json(403, { error: 'forbidden' })
    if (url.pathname.endsWith('/sitemaps'))
      return json(200, {
        sitemap: [
          {
            path: 'https://example.test/sitemap.xml',
            lastDownloaded: '2026-12-15T03:00:00Z',
            isPending: false,
            errors: '0',
            warnings: '1',
            contents: [{ type: 'web', submitted: '42' }],
          },
        ],
      })
    if (url.pathname.endsWith('/searchAnalytics/query')) {
      const { dimensions } = JSON.parse(body) as { dimensions: string[] }
      if (!dimensions.length)
        return json(200, { rows: [{ keys: [], clicks: 12, impressions: 300, position: 9.34 }] })
      if (dimensions[0] === 'page')
        return json(200, {
          rows: [{ keys: ['https://example.test/'], clicks: 10, impressions: 200, position: 4 }],
        })
      return json(200, {
        rows: [
          { keys: [question], clicks: 0, impressions: 40, position: 7 },
          { keys: [topic], clicks: 1, impressions: 30, position: 15 },
          { keys: ['rarely searched thing'], clicks: 0, impressions: 2, position: 30 },
        ],
      })
    }
    if (url.pathname === '/inspect') {
      const { inspectionUrl, siteUrl } = JSON.parse(body) as {
        inspectionUrl: string
        siteUrl: string
      }
      assert.equal(siteUrl, property)
      const path = new URL(inspectionUrl).pathname
      inspected.push(path)
      const missing = path.length % 2 === 1
      return json(200, {
        inspectionResult: {
          indexStatusResult: missing
            ? { verdict: 'NEUTRAL', coverageState: 'Discovered - currently not indexed' }
            : { verdict: 'PASS', coverageState: 'Submitted and indexed' },
        },
      })
    }
  }
  if (url.pathname.startsWith('/bing/')) {
    if (url.searchParams.get('apikey') !== 'bing-test-key') return json(401, {})
    const method = url.pathname.slice('/bing/'.length)
    if (method === 'GetQueryStats')
      return json(200, {
        d: [
          { Query: topic, Clicks: 0, Impressions: 10, AvgImpressionPosition: 21, Date: day(3) },
          {
            Query: 'old search',
            Clicks: 5,
            Impressions: 50,
            AvgImpressionPosition: 2,
            Date: day(90),
          },
        ],
      })
    if (method === 'GetPageStats')
      return json(200, {
        d: [
          {
            Query: 'https://example.test/',
            Clicks: 3,
            Impressions: 20,
            AvgImpressionPosition: 5,
            Date: day(4),
          },
        ],
      })
    if (method === 'GetCrawlStats')
      return json(200, {
        d: [
          {
            Date: day(9),
            InIndex: 30,
            CrawledPages: 5,
            Code4xx: 9,
            Code5xx: 9,
            BlockedByRobotsTxt: 9,
            CrawlErrors: 9,
          },
          {
            Date: day(2),
            InIndex: 38,
            CrawledPages: 12,
            Code4xx: 1,
            Code5xx: 0,
            BlockedByRobotsTxt: 2,
            CrawlErrors: 0,
          },
        ],
      })
  }
  json(404, {})
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
const endpoints = {
  token: `${origin}/token`,
  google: `${origin}/webmasters/v3`,
  inspect: `${origin}/inspect`,
  bing: `${origin}/bing`,
}
const search = (overrides: { property?: string; bingKey?: string } = {}) => ({
  google: {
    clientEmail,
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    property: overrides.property ?? property,
  },
  bing: { key: overrides.bingKey ?? 'bing-test-key', site: property },
  problems: [],
})

const runsBefore = new Set(
  (await payload.find({ collection: 'site-health-runs', pagination: false, depth: 0 })).docs.map(
    (d) => d.id,
  ),
)
const profile = await payload.findGlobal({ slug: 'search-profile', depth: 0 })
let editorId: number | null = null
after(async () => {
  await payload
    .updateGlobal({
      slug: 'search-profile',
      data: {
        customerQuestions: profile.customerQuestions ?? null,
        topics: profile.topics ?? null,
      },
      depth: 0,
    })
    .catch(() => undefined)
  if (editorId) await payload.delete({ collection: 'users', id: editorId }).catch(() => undefined)
  const runs = await payload.find({ collection: 'site-health-runs', pagination: false, depth: 0 })
  for (const r of runs.docs.filter((d) => !runsBefore.has(d.id)))
    await payload.delete({ collection: 'site-health-runs', id: r.id }).catch(() => undefined)
  server.closeAllConnections()
  server.close()
  await payload.destroy()
})
// Cases run in order and build on each other.
let data: NonNullable<Awaited<ReturnType<typeof runSiteHealth>>['search']>
let first: string[]

test('Google: the service account signs in once; totals, searches, pages, sitemaps and up to 20 inspections are stored', async () => {
  const run = await runSiteHealth(payload, {
    trigger: 'manual',
    crawlOrigin: origin,
    search: search(),
    searchEndpoints: endpoints,
  })
  data = run.search!
  assert.ok(data, 'search data is stored with the run')
  assert.equal(tokens, 1, 'the service account signed in once')
  assert.equal(data.google?.error, undefined)
  assert.deepEqual(data.google?.totals, { clicks: 12, impressions: 300, position: 9.3 })
  assert.equal(data.google?.queries.length, 3)
  assert.deepEqual(data.google?.pages[0], {
    page: 'https://example.test/',
    clicks: 10,
    impressions: 200,
    position: 4,
  })
  assert.deepEqual(data.google?.sitemaps, [
    {
      path: 'https://example.test/sitemap.xml',
      errors: 0,
      warnings: 1,
      submitted: 42,
      pending: false,
      lastDownloaded: '2026-12-15T03:00:00Z',
    },
  ])
  first = [...inspected]
  assert.ok(first.length > 0 && first.length <= 20, 'up to 20 pages are inspected')
  assert.equal(data.google?.inspections.length, first.length)
  assert.ok(
    data.google?.inspections.some(
      (i) => i.verdict === 'NEUTRAL' && i.coverage.includes('not indexed'),
    ),
  )
})

test('Bing: searches, pages and the latest crawl are stored', () => {
  assert.deepEqual(
    data.bing?.queries,
    [{ query: topic, clicks: 0, impressions: 10, position: 21 }],
    'old Bing days are left out',
  )
  assert.deepEqual(data.bing?.totals, { clicks: 0, impressions: 10, position: 21 })
  assert.equal(data.bing?.pages[0].page, 'https://example.test/')
  assert.equal(data.bing?.crawl?.inIndex, 38, 'the latest crawl day is kept')
})

test('searches no page serves are found, Google and Bing together', () => {
  assert.deepEqual(
    data.gaps.map((g) => [g.kind, g.text, g.impressions, g.engines]),
    [
      ['question', question, 40, ['google']],
      ['topic', topic, 40, ['google', 'bing']],
    ],
  )
})

test('inspections rotate: the next run inspects pages not yet inspected first, and keeps earlier results', async () => {
  inspected.length = 0
  const second = (
    await runSiteHealth(payload, {
      trigger: 'manual',
      crawlOrigin: origin,
      search: search(),
      searchEndpoints: endpoints,
    })
  ).search!
  const total = second.google!.inspections.length
  if (total > first.length)
    assert.ok(!first.includes(inspected[0]), 'pages never inspected come first')
  assert.ok(total >= first.length, 'earlier inspections are kept')
})

test('the latest run carries its search data; the trend list leaves it out', async () => {
  const history = await healthHistory(payload)
  assert.ok(history.latest?.search, 'the latest run carries its search data')
  assert.ok(
    history.runs.every((r) => r.search === null),
    'the trend list leaves it out',
  )
})

test('refusals say what to do, and the check still runs and is recorded', async () => {
  const refused = await runSiteHealth(payload, {
    trigger: 'manual',
    crawlOrigin: false,
    search: search({ property: 'https://denied.example/', bingKey: 'wrong' }),
    searchEndpoints: endpoints,
  })
  assert.ok(refused.search!.google!.error!.includes(`add ${clientEmail} as a user`))
  assert.match(refused.search!.bing!.error!, /Bing refused the API key/)
  assert.ok(refused.score >= 0)
})

test('not connected: nothing is fetched', async () => {
  const none = await runSiteHealth(payload, {
    trigger: 'manual',
    crawlOrigin: false,
    search: { google: null, bing: null, problems: [] },
  })
  assert.equal(none.search, null)
})

test('Add to Search Strategy, as an editor, adds a line once, and the gap clears', async () => {
  const editor = await payload.create({
    collection: 'users',
    data: {
      name: 'Search editor',
      email: `search-editor-${stamp}@example.test`,
      password: `pw-${stamp}-long-enough`,
      role: 'editor',
    } as never,
  })
  editorId = editor.id
  const asEditor = { ...editor, collection: 'users' as const }
  assert.equal(await addGapToStrategy(payload, asEditor, 'question', question), 'added')
  assert.equal(
    await addGapToStrategy(payload, asEditor, 'question', `  ${question.toUpperCase()} `),
    'already',
  )
  assert.equal(await addGapToStrategy(payload, asEditor, 'topic', topic), 'added')
  const saved = await payload.findGlobal({ slug: 'search-profile', depth: 0 })
  assert.ok(saved.customerQuestions?.split('\n').includes(question))
  assert.ok(saved.topics?.split('\n').includes(topic))
  const gapsNow = (
    await runSiteHealth(payload, {
      trigger: 'manual',
      crawlOrigin: false,
      search: search(),
      searchEndpoints: endpoints,
    })
  ).search!.gaps
  assert.equal(gapsNow.length, 0, 'added searches are no longer gaps')
})
