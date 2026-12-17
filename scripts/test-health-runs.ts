// Scheduled Site health on a disposable database: a run records the workspace check, a crawl of
// a stand-in Live site and alerts (facts due for review, broken links with redirect suggestions);
// the next run knows which alerts are new; new alerts reach editors through the bell; the daily
// job is scheduled through Payload's scheduler; old runs are removed.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, test } from 'node:test'
import nextEnv from '@next/env'
import type { PaginatedDocs } from 'payload'
import type { PayloadJob } from '../src/payload-types'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const { runSiteHealth, healthHistory, healthTask, healthQueue, keepDays } =
  await import('../src/lib/health-runs')
const { notificationsFor } = await import('../src/lib/notifications')
const payload = await getPayload({ config })

// A stand-in Live site: the homepage links to a page and to one that is gone.
const live: Record<string, [number, string]> = {
  '/': [
    200,
    '<html lang="en"><body><main><h1>Home</h1><a href="/about">About</a><a href="/gone-page">Gone</a></main></body></html>',
  ],
  '/about': [
    200,
    '<html lang="en"><body><main><h1>About</h1><a href="/">Home</a></main></body></html>',
  ],
}
const server = createServer((req, res) => {
  const path = (req.url || '/').split('?')[0]
  if (path === '/sitemap.xml') {
    res.setHeader('content-type', 'application/xml')
    const { port } = server.address() as { port: number }
    return res.end(
      `<urlset><url><loc>http://127.0.0.1:${port}/</loc></url><url><loc>http://127.0.0.1:${port}/about</loc></url></urlset>`,
    )
  }
  const [status, html] = live[path] ?? [404, '<html><body>Not found</body></html>']
  res.statusCode = status
  res.setHeader('content-type', 'text/html')
  res.end(html)
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`

const stamp = Date.now()
const made: {
  collection: 'users' | 'pages' | 'approved-facts' | 'site-health-runs'
  id: number
}[] = []
const before = new Set(
  (await payload.find({ collection: 'site-health-runs', pagination: false, depth: 0 })).docs.map(
    (d) => d.id,
  ),
)
after(async () => {
  for (const { collection, id } of made.reverse())
    await payload.delete({ collection, id, overrideAccess: true }).catch(() => undefined)
  // Runs made by this test that weren't recorded above, and its scheduled job.
  const runs = await payload.find({ collection: 'site-health-runs', pagination: false, depth: 0 })
  for (const run of runs.docs.filter((d) => !before.has(d.id)))
    await payload.delete({ collection: 'site-health-runs', id: run.id }).catch(() => undefined)
  await payload
    .delete({ collection: 'payload-jobs', where: { taskSlug: { equals: healthTask } } })
    .catch(() => undefined)
  server.closeAllConnections()
  server.close()
  await payload.destroy()
})
const person = async (role: string) => {
  const user = await payload.create({
    collection: 'users',
    data: {
      name: `Health ${role}`,
      email: `health-${role}-${stamp}@example.test`,
      password: `pw-${stamp}-${role}-long-enough`,
      role,
    } as never,
  })
  made.push({ collection: 'users', id: user.id })
  return { ...user, collection: 'users' as const }
}
const editor = await person('editor')
const contributor = await person('contributor')
const fact = await payload.create({
  collection: 'approved-facts',
  data: {
    statement: `Health check fact ${stamp}`,
    category: 'company',
    sourceNote: 'Test',
    verification: 'verified',
    reviewAt: new Date(Date.now() - 86_400_000).toISOString(),
  } as never,
})
made.push({ collection: 'approved-facts', id: fact.id })
const slug = `health-check-target-${stamp}`
const page = await payload.create({
  collection: 'pages',
  data: {
    title: `Health check ${stamp}`,
    slug,
    summary: 'A page used by the Site health test.',
    composition: {
      root: { props: {} },
      content: [
        {
          type: 'Text',
          props: {
            id: 'health-text',
            heading: 'Links',
            body: `See [the old page](/health-check-target-${stamp}-old).`,
            width: 'narrow',
          },
        },
      ],
    },
  } as never,
})
made.push({ collection: 'pages', id: page.id })
// An old run, past the retention period.
const old = await payload.create({
  collection: 'site-health-runs',
  data: {
    trigger: 'scheduled',
    score: 50,
    blockers: 0,
    warnings: 0,
    suggestions: 0,
    records: 0,
    alerts: [],
    newAlerts: 0,
    createdAt: new Date(Date.now() - (keepDays + 5) * 86_400_000).toISOString(),
  } as never,
  overrideAccess: true,
})

// Cases run in order and build on each other.
let first: Awaited<ReturnType<typeof runSiteHealth>>
let second: Awaited<ReturnType<typeof runSiteHealth>>
let queued: PaginatedDocs<PayloadJob>

test('a run records the workspace check, a crawl of Live and alerts, all new, and removes runs past the retention period', async () => {
  first = await runSiteHealth(payload, { trigger: 'manual', crawlOrigin: origin })
  made.push({ collection: 'site-health-runs', id: first.id })
  assert.equal(first.trigger, 'manual')
  assert.ok(first.records > 0 && first.score >= 0 && first.score <= 100)
  assert.ok(first.crawl && 'pages' in first.crawl, JSON.stringify(first.crawl))
  assert.equal(first.crawl.pages, 3)
  assert.equal(first.crawl.broken, 1)
  const keys = new Map(first.alerts.map((a) => [a.key, a]))
  const due = keys.get(`fact:${fact.id}`)
  assert.ok(due?.new, 'the due fact is a new alert')
  assert.equal(due.href, `/admin/collections/approved-facts/${fact.id}`)
  const broken = keys.get(`link:/health-check-target-${stamp}-old`)
  assert.deepEqual(broken?.redirect, {
    from: `/health-check-target-${stamp}-old`,
    to: `/${slug}`,
  })
  const gone = keys.get('link:/gone-page')
  assert.match(gone?.title ?? '', /HTTP 404 on Live/)
  assert.match(gone?.detail ?? '', /Live: \//)
  await assert.rejects(
    payload.findByID({ collection: 'site-health-runs', id: old.id }),
    'runs past the retention period are removed',
  )
})

test('new alerts reach editors and administrators through the bell, not contributors', async () => {
  const forEditor = await notificationsFor(payload, editor as never)
  const item = forEditor.items.find((n) => n.id === `health-${first.id}`)
  assert.equal(item?.kind, 'site-health')
  assert.match(item?.title ?? '', /^Site health found .*fact.* due for review/)
  const forContributor = await notificationsFor(payload, contributor as never)
  assert.ok(!forContributor.items.some((n) => n.kind === 'site-health'))
})

test('when nothing changed, the next run has no new alerts and no notification', async () => {
  second = await runSiteHealth(payload, { crawlOrigin: origin })
  made.push({ collection: 'site-health-runs', id: second.id })
  assert.equal(second.newAlerts, 0)
  assert.ok(!second.alerts.some((a) => a.new))
  assert.ok(
    !(await notificationsFor(payload, editor as never)).items.some(
      (n) => n.id === `health-${second.id}`,
    ),
  )
})

test('fixed problems clear their alerts, and history lists runs newest first without alerts', async () => {
  // Fixed: the fact reviewed, the link redirected, so their alerts clear.
  await payload.update({
    collection: 'approved-facts',
    id: fact.id,
    data: { reviewAt: new Date(Date.now() + 30 * 86_400_000).toISOString() } as never,
  })
  const redirect = await payload.create({
    collection: 'redirects',
    data: { from: `/health-check-target-${stamp}-old`, to: `/${slug}` },
  })
  try {
    const third = await runSiteHealth(payload, { crawlOrigin: false })
    made.push({ collection: 'site-health-runs', id: third.id })
    assert.equal(third.crawl, null)
    assert.ok(!third.alerts.some((a) => a.key === `fact:${fact.id}`))
    assert.ok(!third.alerts.some((a) => a.key === `link:/health-check-target-${stamp}-old`))
    // History for Overview: newest first, without alerts.
    const history = await healthHistory(payload)
    assert.equal(history.latest?.id, third.id)
    assert.deepEqual(
      history.runs.slice(0, 3).map((r) => r.id),
      [third.id, second.id, first.id],
    )
    assert.ok(!('alerts' in history.runs[0]))
  } finally {
    await payload.delete({ collection: 'redirects', id: redirect.id })
  }
})

test("Payload's scheduler queues the daily job once, for the next 05:00 UTC", async () => {
  await payload.jobs.handleSchedules({ allQueues: true })
  await payload.jobs.handleSchedules({ allQueues: true })
  queued = await payload.find({
    collection: 'payload-jobs',
    where: { and: [{ taskSlug: { equals: healthTask } }, { completedAt: { exists: false } }] },
    depth: 0,
  })
  assert.equal(queued.docs.length, 1)
  assert.equal(queued.docs[0].queue, healthQueue)
  const at = new Date(String(queued.docs[0].waitUntil))
  assert.equal(`${at.getUTCHours()}:${at.getUTCMinutes()}`, '5:0')
  assert.ok(at.getTime() > Date.now())
})

test('the daily job, once due, records a scheduled run', async () => {
  // Run as the scheduler would, once it's due: a scheduled run is recorded.
  await payload.update({
    collection: 'payload-jobs',
    id: queued.docs[0].id,
    data: { waitUntil: new Date(Date.now() - 1000).toISOString() } as never,
  })
  await payload.jobs.run({ queue: healthQueue })
  const latest = (await healthHistory(payload)).latest!
  made.push({ collection: 'site-health-runs', id: latest.id })
  assert.equal(latest.trigger, 'scheduled')
  assert.ok(latest.id > first.id)
})
