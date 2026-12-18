import type { Payload, TaskConfig } from 'payload'
import { loadAuditInput } from './site-audit-load'
import { auditSite } from './site-audit'
import { collectSearchData, searchEndpoints } from './search-run'
import { searchConfig, type Endpoints, type SearchConfig } from './search-console'
import type { SearchData } from './search-data'
import { crawlSite, type Crawl } from './audit/crawl'
import {
  brokenOnLive,
  healthAlerts,
  newAlerts,
  type Alert,
  type BrokenOnLive,
} from './health-alerts'
import { siteOrigin } from './urls'
import { pruneMeasurements } from './measure-store'
import { pruneErrors } from './error-log'

// Scheduled Site health: once a day the workspace check (src/lib/site-audit.ts) runs, Live is
// crawled as visitors see it (src/lib/audit/crawl.ts), and the result is kept as a run
// (site-health-runs) for the history and trends on Overview. Alerts that weren't in the previous
// run reach editors and administrators through the bell (src/lib/notifications.ts).
// The job runs through the same scheduler as scheduled publishing (docs/OPERATIONS.md); local
// development runs it by itself. Editors and administrators can also run a check now.
export const healthTask = 'checkSiteHealth'
export const healthQueue = 'site-health'
// Daily at 05:00 UTC (seconds first).
export const healthSchedule = '0 0 5 * * *'
// About thirteen months of history.
export const keepDays = 400
// The crawl stays small enough to finish inside one scheduler request.
export const crawlLimits = { max: 100, budgetMs: 60_000, perRequestMs: 10_000, concurrency: 4 }

export type StoredAlert = Alert & { new?: boolean }
export type CrawlSummary =
  | {
      origin: string
      score: number
      pages: number
      broken: number
      stopped: Crawl['stopped']
    }
  | { skipped: string }
export type HealthRun = {
  id: number
  at: string
  trigger: 'scheduled' | 'manual'
  score: number
  counts: { blocker: number; warning: number; recommendation: number }
  records: number
  crawl: CrawlSummary | null
  alerts: StoredAlert[]
  newAlerts: number
  // Search Console and Bing (src/lib/search-run.ts); null when neither is connected.
  search: SearchData | null
}

type Options = {
  trigger?: HealthRun['trigger']
  now?: Date
  // Where to crawl; false skips the crawl. Defaults to the site's own address once something is
  // on Live.
  crawlOrigin?: string | false
  // Search Console and Bing; defaults to the hosting settings (src/lib/search-console.ts).
  search?: SearchConfig
  searchEndpoints?: Endpoints
}

export async function runSiteHealth(payload: Payload, options: Options = {}): Promise<HealthRun> {
  const now = options.now ?? new Date()
  const input = await loadAuditInput(payload, null)
  const audit = auditSite(input)
  const [facts, redirects, publication, previous] = await Promise.all([
    payload.find({
      collection: 'approved-facts',
      where: { reviewAt: { less_than_equal: now.toISOString() } },
      select: { statement: true, reviewAt: true },
      sort: 'reviewAt',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'redirects',
      select: { from: true },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    }),
    payload.findGlobal({ slug: 'publication', depth: 0, overrideAccess: true }),
    latestRun(payload),
  ])
  let crawl: CrawlSummary | null = null
  let liveBroken: BrokenOnLive[] = []
  const origin = options.crawlOrigin ?? siteOrigin()
  if (origin === false) crawl = null
  else if (options.crawlOrigin === undefined && !publication.liveRelease)
    crawl = { skipped: 'Nothing is on Live yet.' }
  else {
    try {
      const result = await crawlSite({ origin, ...crawlLimits })
      if (!result.pages.some((p) => p.status > 0))
        crawl = { skipped: `Live couldn't be reached at ${result.origin}.` }
      else {
        liveBroken = brokenOnLive(result)
        crawl = {
          origin: result.origin,
          score: result.summary.score,
          pages: result.pages.length,
          broken: liveBroken.length,
          stopped: result.stopped,
        }
      }
    } catch (error) {
      crawl = { skipped: `The crawl failed: ${error instanceof Error ? error.message : error}` }
    }
  }
  const alerts = healthAlerts({
    issues: audit.issues,
    dueFacts: facts.docs.map((f) => ({
      id: f.id,
      statement: String(f.statement ?? ''),
      reviewAt: String(f.reviewAt),
    })),
    brokenOnLive: liveBroken,
    redirected: redirects.docs.map((r) => String(r.from)),
  })
  const search = await collectSearchData({
    input,
    previous: previous?.search ?? null,
    live: Boolean(publication.liveRelease) || typeof options.crawlOrigin === 'string',
    origin: typeof options.crawlOrigin === 'string' ? options.crawlOrigin : siteOrigin(),
    now,
    config: options.search ?? searchConfig(process.env, siteOrigin()),
    endpoints: options.searchEndpoints ?? searchEndpoints(),
  })
  const fresh = new Set(newAlerts(alerts, previous?.alerts ?? null).map((a) => a.key))
  const stored: StoredAlert[] = alerts.map((a) => (fresh.has(a.key) ? { ...a, new: true } : a))
  const doc = await payload.create({
    collection: 'site-health-runs',
    data: {
      trigger: options.trigger ?? 'scheduled',
      score: audit.score,
      blockers: audit.counts.blocker,
      warnings: audit.counts.warning,
      suggestions: audit.counts.recommendation,
      records: audit.pages.length,
      crawl,
      alerts: stored,
      newAlerts: fresh.size,
      search,
    },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'site-health-runs',
    where: {
      createdAt: { less_than: new Date(now.getTime() - keepDays * 86_400_000).toISOString() },
    },
    overrideAccess: true,
  })
  // The daily run also clears measurements past their 400 days (src/lib/measure-store.ts) and
  // server errors not seen for 90 days (src/lib/error-log.ts).
  await pruneMeasurements(payload, now)
  await pruneErrors(payload, now)
  return toRun(doc as unknown as Record<string, unknown>)
}

function toRun(doc: Record<string, unknown>): HealthRun {
  return {
    id: Number(doc.id),
    at: String(doc.createdAt),
    trigger: doc.trigger === 'manual' ? 'manual' : 'scheduled',
    score: Number(doc.score),
    counts: {
      blocker: Number(doc.blockers),
      warning: Number(doc.warnings),
      recommendation: Number(doc.suggestions),
    },
    records: Number(doc.records),
    crawl: (doc.crawl as CrawlSummary | null) ?? null,
    alerts: Array.isArray(doc.alerts) ? (doc.alerts as StoredAlert[]) : [],
    newAlerts: Number(doc.newAlerts) || 0,
    search: (doc.search as SearchData | null) ?? null,
  }
}

export async function latestRun(payload: Payload): Promise<HealthRun | null> {
  const { docs } = await payload.find({
    collection: 'site-health-runs',
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0] ? toRun(docs[0] as unknown as Record<string, unknown>) : null
}

// Recent runs, newest first, without their alerts or search data (for trends); the latest run
// in full.
export async function healthHistory(payload: Payload, limit = 60) {
  const { docs } = await payload.find({
    collection: 'site-health-runs',
    sort: '-createdAt',
    limit,
    depth: 0,
    select: { search: false },
    overrideAccess: true,
  })
  const runs = docs.map((d) => toRun(d as unknown as Record<string, unknown>))
  return {
    latest: runs[0] ? await latestRun(payload) : null,
    // Search data isn't selected for the list.
    runs: runs.map(({ alerts, ...run }) => ({ ...run, search: null, alertCount: alerts.length })),
  }
}

// Runs with new alerts since `since`, for the bell.
export async function runsWithNewAlerts(payload: Payload, since: string, limit: number) {
  const { docs } = await payload.find({
    collection: 'site-health-runs',
    where: { and: [{ createdAt: { greater_than: since } }, { newAlerts: { greater_than: 0 } }] },
    sort: '-createdAt',
    limit,
    depth: 0,
    overrideAccess: true,
  })
  return docs.map((d) => toRun(d as unknown as Record<string, unknown>))
}

export const healthCheckTask: TaskConfig<{ input: object; output: { run: number } }> = {
  slug: healthTask,
  label: 'Check the site’s health',
  retries: 0,
  schedule: [{ cron: healthSchedule, queue: healthQueue }],
  inputSchema: [],
  outputSchema: [{ name: 'run', type: 'number', required: true }],
  handler: async ({ req }) => {
    const run = await runSiteHealth(req.payload, { trigger: 'scheduled' })
    return { output: { run: run.id } }
  },
}
