import { analyzePage, analyzeSite, type PageReport, type SiteReport } from './analyze'

// Crawls a running site from its homepage and sitemap, as a visitor or crawler sees it, and
// analyses what it finds (src/lib/audit/analyze.ts). Used by the audit CLI (scripts/audit.ts) and
// the scheduled Site health check (src/lib/health-runs.ts). Same-origin pages only.
export type CrawlOptions = {
  origin: string
  // Most pages to fetch.
  max?: number
  // Stop starting new requests after this long; pages in flight still finish.
  budgetMs?: number
  perRequestMs?: number
  concurrency?: number
  headers?: Record<string, string>
  onPage?: (count: number) => void
}
export type Crawl = SiteReport & { production: boolean; stopped: 'done' | 'max' | 'time' }

const skip = /^\/(admin|api|editor|workspace-preview|preview|_next)(\/|$)/

export function crawlHeaders(): Record<string, string> {
  return {
    'User-Agent': 'DesignOS-Audit/1.0 (+site owner audit)',
    ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
      : {}),
  }
}

export async function crawlSite(options: CrawlOptions): Promise<Crawl> {
  const origin = new URL(options.origin).origin
  const max = Math.min(options.max ?? 200, 2000)
  const deadline = Date.now() + (options.budgetMs ?? Number.POSITIVE_INFINITY)
  const headers = options.headers ?? crawlHeaders()
  const perRequest = options.perRequestMs ?? 20000

  async function get(url: string, redirects = 0) {
    const started = Date.now()
    const res = await fetch(url, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(perRequest),
    })
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location && redirects < 10) {
      await res.body?.cancel()
      const next = new URL(location, url).href
      const result: {
        status: number
        url: string
        redirects: number
        body: string
        headers: Record<string, string>
        ms: number
      } = await get(next, redirects + 1)
      return { ...result, ms: result.ms + (Date.now() - started) }
    }
    const body = await res.text()
    return {
      status: res.status,
      url,
      redirects,
      body,
      headers: Object.fromEntries(res.headers.entries()),
      ms: Date.now() - started,
    }
  }
  async function optional(url: string) {
    try {
      const r = await get(url)
      return r.status === 200 ? r.body : null
    } catch {
      return null
    }
  }
  async function sitemapURLs(url: string, depth = 0): Promise<string[] | null> {
    const xml = await optional(url)
    if (!xml) return null
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) =>
      m[1].replace(/&amp;/g, '&'),
    )
    if (/<sitemapindex/i.test(xml) && depth < 2)
      return (await Promise.all(locs.map((l) => sitemapURLs(l, depth + 1))))
        .flat()
        .filter((u): u is string => Boolean(u))
    return locs
  }

  const [robotsText, sitemap, llmsTxt] = await Promise.all([
    optional(`${origin}/robots.txt`),
    sitemapURLs(`${origin}/sitemap.xml`),
    optional(`${origin}/llms.txt`),
  ])
  const queue = [`${origin}/`, ...(sitemap || []).filter((u) => u.startsWith(origin))]
  const seen = new Set<string>()
  const pages: PageReport[] = []
  let inflight = 0
  let stopped: Crawl['stopped'] = 'done'
  async function worker() {
    while (pages.length + inflight < max) {
      if (Date.now() > deadline) {
        stopped = 'time'
        return
      }
      if (!queue.length) {
        // Other workers may still discover links; stop only when nothing is in flight.
        if (!inflight) return
        await new Promise((resolve) => setTimeout(resolve, 50))
        continue
      }
      const url = queue.shift()!
      if (seen.has(url)) continue
      seen.add(url)
      inflight++
      try {
        const r = await get(url)
        const page = analyzePage({
          url,
          status: r.status,
          finalURL: r.url,
          redirects: r.redirects,
          ms: r.ms,
          html: r.body,
          headers: r.headers,
          origin,
        })
        pages.push(page)
        for (const link of page.links)
          if (link.internal && !seen.has(link.href) && !skip.test(new URL(link.href).pathname))
            queue.push(link.href)
        options.onPage?.(pages.length)
      } catch (error) {
        const page = analyzePage({ url, status: 0, html: '', origin, headers: {} })
        page.issues.push({
          level: 'blocker',
          area: 'structure',
          url,
          message: `Request failed: ${error instanceof Error ? error.message : error}`,
        })
        pages.push(page)
      } finally {
        inflight--
      }
    }
    if (stopped === 'done' && queue.some((u) => !seen.has(u))) stopped = 'max'
  }
  await Promise.all(Array.from({ length: options.concurrency ?? 4 }, worker))
  // A production site sends indexable pages; previews/local send noindex, so skip launch-only checks.
  const production = pages.some((p) => p.indexable)
  const report = analyzeSite({
    origin,
    pages,
    robotsText,
    sitemapURLs: sitemap,
    llmsTxt,
    production,
  })
  return { ...report, production, stopped }
}
