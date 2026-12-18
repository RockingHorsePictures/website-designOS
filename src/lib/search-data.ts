// Search data from Google Search Console and Bing Webmaster Tools (owner decision 2026-12-17:
// a Google service account and a Bing API key, set in hosting). Fetched with the daily Site health
// run (src/lib/search-console.ts) and shown on Overview. Pure: shaping, gaps and dates.
import { answers, type PageText } from './strategy-check'

export type QueryRow = { query: string; clicks: number; impressions: number; position: number }
export type PageRow = { page: string; clicks: number; impressions: number; position: number }
export type Sitemap = {
  path: string
  errors: number
  warnings: number
  submitted: number
  pending: boolean
  lastDownloaded: string | null
}
// Google's URL Inspection result for one page (its index status only).
export type Inspection = {
  path: string
  verdict: string
  coverage: string
  at: string
}
export type BingCrawl = {
  date: string
  inIndex: number
  crawled: number
  code4xx: number
  code5xx: number
  blocked: number
  crawlErrors: number
}
export type Totals = { clicks: number; impressions: number; position: number }
export type GoogleData = {
  error?: string
  totals: Totals | null
  queries: QueryRow[]
  pages: PageRow[]
  sitemaps: Sitemap[]
  inspections: Inspection[]
}
export type BingData = {
  error?: string
  totals: Totals | null
  queries: QueryRow[]
  pages: PageRow[]
  crawl: BingCrawl | null
}
export type Gap = {
  kind: 'question' | 'topic'
  text: string
  impressions: number
  position: number
  engines: ('google' | 'bing')[]
}
export type SearchData = {
  from: string
  to: string
  google: GoogleData | null
  bing: BingData | null
  gaps: Gap[]
}

// Rows kept per list, and pages inspected per day (Google allows 2,000 a day per property).
export const keepRows = 100
export const inspectPerDay = 20

const questionStart =
  /^(who|what|when|where|why|how|which|can|could|does|do|did|is|are|should|will|would)\b/i
export const questionLike = (query: string) =>
  questionStart.test(query.trim()) || query.trim().endsWith('?')
export const normalQuery = (query: string) => query.toLowerCase().replace(/\s+/g, ' ').trim()

// The 28 days Search Console has settled data for: it lags by about two days.
export function searchWindow(now: Date) {
  const day = (offset: number) =>
    new Date(now.getTime() - offset * 86_400_000).toISOString().slice(0, 10)
  return { from: day(29), to: day(2) }
}

// Bing's JSON dates look like "/Date(1316156400000-0700)/".
export function bingDate(value: unknown): string | null {
  const match = /\/Date\((-?\d+)/.exec(String(value ?? ''))
  return match ? new Date(Number(match[1])).toISOString() : null
}

type BingRow = {
  Query?: string
  Clicks?: number
  Impressions?: number
  AvgImpressionPosition?: number
  Date?: string
}
// Bing returns a row per query (or page) and day; these add the days from `from` on.
export function sumBing(rows: BingRow[], from: string, limit = keepRows): QueryRow[] {
  const totals = new Map<string, { clicks: number; impressions: number; weighted: number }>()
  for (const row of rows) {
    const date = bingDate(row.Date)
    if (!row.Query || (date && date.slice(0, 10) < from)) continue
    const t = totals.get(row.Query) ?? { clicks: 0, impressions: 0, weighted: 0 }
    const impressions = Number(row.Impressions) || 0
    t.clicks += Number(row.Clicks) || 0
    t.impressions += impressions
    t.weighted += impressions * (Number(row.AvgImpressionPosition) || 0)
    totals.set(row.Query, t)
  }
  return [...totals]
    .map(([query, t]) => ({
      query,
      clicks: t.clicks,
      impressions: t.impressions,
      position: t.impressions ? Math.round((t.weighted / t.impressions) * 10) / 10 : 0,
    }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, limit)
}

// Clicks, impressions and the impression-weighted average position of a set of rows.
export function totalsOf(rows: QueryRow[]): Totals | null {
  if (!rows.length) return null
  const impressions = rows.reduce((sum, r) => sum + r.impressions, 0)
  const weighted = rows.reduce((sum, r) => sum + r.impressions * r.position, 0)
  return {
    clicks: rows.reduce((sum, r) => sum + r.clicks, 0),
    impressions,
    position: impressions ? Math.round((weighted / impressions) * 10) / 10 : 0,
  }
}

// Searches people make that the site doesn't serve yet:
// - questions with enough impressions that no page answers and the strategy doesn't list;
// - other searches where the site appears only past the first page, not yet a strategy topic.
// Searches for the brand itself are left out.
export function searchGaps({
  google = [],
  bing = [],
  pages,
  questions,
  topics,
  brand = [],
  minImpressions = 10,
}: {
  google?: QueryRow[]
  bing?: QueryRow[]
  pages: PageText[]
  questions: string[]
  topics: string[]
  brand?: string[]
  minImpressions?: number
}): Gap[] {
  const merged = new Map<
    string,
    { text: string; impressions: number; weighted: number; engines: Set<'google' | 'bing'> }
  >()
  for (const [engine, rows] of [
    ['google', google],
    ['bing', bing],
  ] as const)
    for (const row of rows) {
      const key = normalQuery(row.query)
      if (!key) continue
      const m = merged.get(key) ?? { text: key, impressions: 0, weighted: 0, engines: new Set() }
      m.impressions += row.impressions
      m.weighted += row.impressions * row.position
      m.engines.add(engine)
      merged.set(key, m)
    }
  const brands = brand.map(normalQuery).filter((b) => b.length > 2)
  const listed = (list: string[], text: string) =>
    list.some((line) => normalQuery(line) === text) ||
    answers({ text: '', asked: list }, text) === 'asked'
  const gaps: Gap[] = []
  for (const m of merged.values()) {
    if (m.impressions < minImpressions) continue
    if (brands.some((b) => m.text.includes(b))) continue
    const position = Math.round((m.weighted / m.impressions) * 10) / 10
    const base = { text: m.text, impressions: m.impressions, position, engines: [...m.engines] }
    if (questionLike(m.text)) {
      if (listed(questions, m.text)) continue
      if (pages.some((page) => answers(page, m.text))) continue
      gaps.push({ kind: 'question', ...base })
    } else if (position > 10 && !listed(topics, m.text)) gaps.push({ kind: 'topic', ...base })
  }
  return gaps.sort((a, b) => b.impressions - a.impressions).slice(0, 20)
}

// Which pages to inspect today: those never inspected first, then the longest ago.
export function pagesToInspect(paths: string[], previous: Inspection[], limit = inspectPerDay) {
  const last = new Map(previous.map((i) => [i.path, i.at]))
  return [...paths]
    .sort((a, b) => (last.get(a) ?? '').localeCompare(last.get(b) ?? '') || a.localeCompare(b))
    .slice(0, limit)
}

// The latest inspection of each page still on the site.
export function mergeInspections(paths: string[], previous: Inspection[], fresh: Inspection[]) {
  const byPath = new Map(previous.map((i) => [i.path, i]))
  for (const i of fresh) byPath.set(i.path, i)
  const keep = new Set(paths)
  return [...byPath.values()]
    .filter((i) => keep.has(i.path))
    .sort((a, b) => a.path.localeCompare(b.path))
}

export const indexed = (i: Inspection) => i.verdict === 'PASS'
