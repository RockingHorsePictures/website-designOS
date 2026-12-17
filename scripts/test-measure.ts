// First-party measurement on a disposable database: beacons become daily counts, the summary for
// Overview reads visits from AI assistants and Core Web Vitals at the 75th percentile, a day's
// pages are capped, and counts older than 400 days are removed. Uses days in 2001, cleared after.
import assert from 'node:assert/strict'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const { readBeacon, bucketOf } = await import('../src/lib/measure')
const { recordMeasurements, measureSummary, pruneMeasurements, pathsPerDay, minSamples } =
  await import('../src/lib/measure-store')
const payload = await getPayload({ config })
const db = (
  payload.db as unknown as {
    drizzle: { execute: (q: unknown) => Promise<{ rows: Record<string, unknown>[] }> }
  }
).drizzle
const day = (d: string) => new Date(`${d}T12:00:00Z`)

try {
  await db.execute(sql`DELETE FROM designos_measurements WHERE day < '2002-01-01'`)
  // Two days of visits: three from Claude (one by tag), one from Perplexity, five others.
  const visits = (path: string, ref: string | null, utm: string | null = null) => ({
    t: 'visit',
    path,
    landing: true,
    ref,
    utm,
  })
  await recordMeasurements(
    payload,
    readBeacon({
      events: [
        visits('/services', 'https://claude.ai/chat/1'),
        visits('/services', 'https://claude.ai/chat/2'),
        visits('/about', 'https://www.perplexity.ai/search'),
        visits('/', 'https://www.google.com/'),
        visits('/', null),
      ],
    }),
    day('2001-03-01'),
  )
  await recordMeasurements(
    payload,
    readBeacon({
      events: [
        visits('/services/', null, 'claude.ai'),
        visits('/contact', null),
        visits('/contact', 'https://example.com/'),
        visits('/about', null),
      ],
    }),
    day('2001-03-02'),
  )
  // Loading times on phones for /slow: 30 visits, most of them slow; desktop is quick.
  const vitals = [
    ...Array.from({ length: 10 }, () => ({
      t: 'vital',
      path: '/slow',
      name: 'LCP',
      value: 1500,
      device: 'phone',
    })),
    ...Array.from({ length: 20 }, () => ({
      t: 'vital',
      path: '/slow',
      name: 'LCP',
      value: 4500,
      device: 'phone',
    })),
    ...Array.from({ length: 30 }, () => ({
      t: 'vital',
      path: '/slow',
      name: 'LCP',
      value: 900,
      device: 'desktop',
    })),
    // Too few visits for a page to be called slow, though they count site-wide.
    ...Array.from({ length: minSamples - 1 }, () => ({
      t: 'vital',
      path: '/rare',
      name: 'CLS',
      value: 0.5,
      device: 'phone',
    })),
  ]
  for (let i = 0; i < vitals.length; i += 20)
    await recordMeasurements(
      payload,
      readBeacon({ events: vitals.slice(i, i + 20) }),
      day('2001-03-02'),
    )

  const summary = await measureSummary(payload, 28, day('2001-03-02'))
  assert.equal(summary.visits, 9, 'all visits are counted')
  assert.equal(summary.aiVisits, 4, 'visits from assistants are counted')
  assert.deepEqual(summary.byAssistant, [
    { assistant: 'claude', visits: 3 },
    { assistant: 'perplexity', visits: 1 },
  ])
  assert.deepEqual(summary.aiPages[0], { path: '/services', visits: 3, assistants: { claude: 3 } })
  const lcpPhone = summary.vitals.find((v) => v.name === 'LCP' && v.device === 'phone')
  assert.deepEqual(lcpPhone, {
    name: 'LCP',
    device: 'phone',
    p75: 5000,
    rating: 'poor',
    samples: 30,
  })
  const lcpDesktop = summary.vitals.find((v) => v.name === 'LCP' && v.device === 'desktop')
  assert.equal(lcpDesktop?.rating, 'good')
  assert.equal(summary.vitals.find((v) => v.name === 'CLS')?.samples, minSamples - 1)
  assert.deepEqual(summary.slowPages, [
    { path: '/slow', device: 'phone', name: 'LCP', p75: 5000, rating: 'poor' },
  ])
  console.log('✓ visits, assistants, vitals and slow pages are summarised')

  // A shorter window leaves out the earlier day.
  const oneDay = await measureSummary(payload, 1, day('2001-03-02'))
  assert.equal(oneDay.visits, 4)
  assert.equal(oneDay.aiVisits, 1)
  console.log('✓ the window is respected')

  // Concurrent beacons add up rather than overwrite.
  await Promise.all(
    Array.from({ length: 10 }, () =>
      recordMeasurements(
        payload,
        readBeacon({ events: [visits('/busy', null)] }),
        day('2001-03-03'),
      ),
    ),
  )
  const { rows: busy } = await db.execute(
    sql`SELECT count FROM designos_measurements WHERE day = '2001-03-03' AND path = '/busy'`,
  )
  assert.equal(Number(busy[0].count), 10, 'concurrent counts add up')
  console.log('✓ concurrent beacons add up')

  // At most pathsPerDay pages a day; further new paths count as "(other)".
  await recordMeasurements(
    payload,
    Array.from({ length: pathsPerDay + 5 }, (_, i) => ({
      kind: 'visit' as const,
      path: `/p${i}`,
      source: null,
    })),
    day('2001-03-04'),
  )
  const { rows: paths } = await db.execute(
    sql`SELECT count(DISTINCT path)::int AS n, sum(CASE WHEN path = '(other)' THEN count ELSE 0 END)::int AS other FROM designos_measurements WHERE day = '2001-03-04'`,
  )
  assert.equal(Number(paths[0].n), pathsPerDay + 1)
  assert.equal(Number(paths[0].other), 5)
  console.log('✓ a day holds at most', pathsPerDay, 'pages')

  // Counts older than 400 days go.
  await recordMeasurements(
    payload,
    readBeacon({ events: [visits('/old', null)] }),
    day('1999-12-01'),
  )
  await pruneMeasurements(payload, day('2001-03-02'))
  const { rows: old } = await db.execute(
    sql`SELECT 1 FROM designos_measurements WHERE day = '1999-12-01'`,
  )
  assert.equal(old.length, 0, 'old counts are removed')
  const { rows: kept } = await db.execute(
    sql`SELECT 1 FROM designos_measurements WHERE day = '2001-03-01'`,
  )
  assert.ok(kept.length > 0, 'recent counts stay')
  console.log('✓ counts older than 400 days are removed')
  assert.equal(bucketOf('LCP', 4500), bucketOf('LCP', 5000))

  // The AI context carries real visitors' Core Web Vitals for performance reviews, not visits.
  const { aiContext } = await import('../src/lib/ai-context')
  const admin = (
    await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 })
  ).docs[0]
  await recordMeasurements(
    payload,
    readBeacon({
      events: Array.from({ length: minSamples }, () => ({
        t: 'vital',
        path: '/context-check',
        name: 'LCP',
        value: 4500,
        device: 'phone',
      })),
    }),
  )
  const context = await aiContext(payload, { ...admin, collection: 'users' } as never)
  assert.deepEqual(Object.keys(context.performance!).sort(), ['days', 'slowPages', 'vitals'])
  assert.ok(
    context.performance!.slowPages.some(
      (p) => p.path === '/context-check' && p.name === 'LCP' && p.rating === 'poor',
    ),
  )
  assert.ok(context.performance!.vitals.some((v) => v.name === 'LCP' && v.device === 'phone'))
  console.log('✓ the AI context includes real visitors’ Core Web Vitals')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await db
    .execute(sql`DELETE FROM designos_measurements WHERE day < '2002-01-01'`)
    .catch(() => undefined)
  await db
    .execute(sql`DELETE FROM designos_measurements WHERE path = '/context-check'`)
    .catch(() => undefined)
  await payload.destroy()
  process.exit(process.exitCode || 0)
}
