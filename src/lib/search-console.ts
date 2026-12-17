import { createSign } from 'node:crypto'
import {
  keepRows,
  sumBing,
  type BingCrawl,
  type BingData,
  type GoogleData,
  type Inspection,
  type PageRow,
  type QueryRow,
  type Sitemap,
} from './search-data'
import { bingDate, totalsOf } from './search-data'

// Google Search Console through a service account (no sign-in screen) and Bing Webmaster Tools
// through an API key, both set in hosting (docs/OPERATIONS.md → Search data). Read-only: the
// service account needs only Restricted access to the property.
export type GoogleConfig = {
  clientEmail: string
  privateKey: string
  // A URL-prefix property ("https://example.com/") or a domain property ("sc-domain:example.com").
  property: string
}
export type BingConfig = { key: string; site: string }
export type SearchConfig = {
  google: GoogleConfig | null
  bing: BingConfig | null
  // Settings that are present but can't be used, said plainly on Overview.
  problems: string[]
}
export type Endpoints = { token: string; google: string; inspect: string; bing: string }
export const defaultEndpoints: Endpoints = {
  token: 'https://oauth2.googleapis.com/token',
  google: 'https://www.googleapis.com/webmasters/v3',
  inspect: 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
  bing: 'https://ssl.bing.com/webmaster/api.svc/json',
}
const scope = 'https://www.googleapis.com/auth/webmasters.readonly'
const headers = { 'User-Agent': 'DesignOS-SearchData/1.0', Accept: 'application/json' }
const timeout = () => AbortSignal.timeout(20_000)

// GOOGLE_SEARCH_CONSOLE_CREDENTIALS holds the service account's JSON key, as is or base64.
export function searchConfig(
  env: Record<string, string | undefined> = process.env,
  origin = '',
): SearchConfig {
  const problems: string[] = []
  let google: GoogleConfig | null = null
  const raw = env.GOOGLE_SEARCH_CONSOLE_CREDENTIALS?.trim()
  if (raw) {
    try {
      const json = JSON.parse(
        raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'),
      )
      if (typeof json.client_email !== 'string' || typeof json.private_key !== 'string')
        throw new Error('missing fields')
      google = {
        clientEmail: json.client_email,
        privateKey: json.private_key,
        property: env.GOOGLE_SEARCH_CONSOLE_PROPERTY?.trim() || `${origin}/`,
      }
    } catch {
      problems.push(
        'GOOGLE_SEARCH_CONSOLE_CREDENTIALS isn’t a service account key. Paste the whole JSON key file (or it in base64).',
      )
    }
  }
  const key = env.BING_WEBMASTER_API_KEY?.trim()
  const bing = key ? { key, site: env.BING_WEBMASTER_SITE?.trim() || `${origin}/` } : null
  return { google, bing, problems }
}

const b64url = (value: string | Buffer) => Buffer.from(value).toString('base64url')
// The signed assertion a service account exchanges for an access token (RS256).
export function serviceAccountJWT(
  config: Pick<GoogleConfig, 'clientEmail' | 'privateKey'>,
  now: Date,
  aud: string,
) {
  const iat = Math.floor(now.getTime() / 1000)
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify({ iss: config.clientEmail, scope, aud, iat, exp: iat + 3600 }),
  )}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(config.privateKey)
  return `${unsigned}.${b64url(signature)}`
}

class SourceError extends Error {}
async function googleToken(config: GoogleConfig, endpoints: Endpoints, now: Date) {
  let assertion: string
  try {
    assertion = serviceAccountJWT(config, now, endpoints.token)
  } catch {
    throw new SourceError(
      'The service account’s private key can’t be read. Paste the whole JSON key file.',
    )
  }
  const res = await fetch(endpoints.token, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: timeout(),
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string }
  if (!res.ok || !body.access_token)
    throw new SourceError(
      'Google refused the service account’s key. Check it hasn’t been deleted or disabled.',
    )
  return body.access_token
}

async function googleCall<T>(
  url: string,
  token: string,
  config: GoogleConfig,
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...headers,
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: timeout(),
  })
  if (res.status === 403 || res.status === 404)
    throw new SourceError(
      `Google refused access to ${config.property}. In Search Console, add ${config.clientEmail} as a user of that property (Restricted is enough), or set GOOGLE_SEARCH_CONSOLE_PROPERTY to the property's exact name.`,
    )
  if (!res.ok)
    throw new SourceError(`Search Console answered ${res.status}. It will be tried again tomorrow.`)
  return (await res.json()) as T
}

type AnalyticsRow = { keys?: string[]; clicks?: number; impressions?: number; position?: number }
const rows = (body: { rows?: AnalyticsRow[] }) =>
  (body.rows ?? []).map((r) => ({
    key: r.keys?.[0] ?? '',
    clicks: Number(r.clicks) || 0,
    impressions: Number(r.impressions) || 0,
    position: Math.round((Number(r.position) || 0) * 10) / 10,
  }))

export async function fetchGoogle(
  config: GoogleConfig,
  {
    from,
    to,
    inspect,
    origin,
    now,
    endpoints = defaultEndpoints,
  }: {
    from: string
    to: string
    // Paths to inspect today (src/lib/search-data.ts pagesToInspect), on `origin`.
    inspect: string[]
    origin: string
    now: Date
    endpoints?: Endpoints
  },
): Promise<GoogleData> {
  try {
    const token = await googleToken(config, endpoints, now)
    const site = `${endpoints.google}/sites/${encodeURIComponent(config.property)}`
    // No dimension: one row with the property's totals.
    const query = (dimension?: 'query' | 'page') =>
      googleCall<{ rows?: AnalyticsRow[] }>(`${site}/searchAnalytics/query`, token, config, {
        startDate: from,
        endDate: to,
        dimensions: dimension ? [dimension] : [],
        rowLimit: dimension ? keepRows : 1,
        type: 'web',
      })
    const [totals, queries, pages, sitemaps] = await Promise.all([
      query(),
      query('query'),
      query('page'),
      googleCall<{ sitemap?: Record<string, unknown>[] }>(`${site}/sitemaps`, token, config),
    ])
    const inspections: Inspection[] = []
    for (const path of inspect) {
      const result = await googleCall<{
        inspectionResult?: { indexStatusResult?: { verdict?: string; coverageState?: string } }
      }>(endpoints.inspect, token, config, {
        inspectionUrl: `${origin}${path}`,
        siteUrl: config.property,
      })
      const status = result.inspectionResult?.indexStatusResult
      inspections.push({
        path,
        verdict: status?.verdict ?? 'VERDICT_UNSPECIFIED',
        coverage: status?.coverageState ?? '',
        at: now.toISOString(),
      })
    }
    const total = rows(totals)[0]
    return {
      totals: total
        ? { clicks: total.clicks, impressions: total.impressions, position: total.position }
        : null,
      queries: rows(queries).map(({ key, ...r }) => ({ query: key, ...r }) satisfies QueryRow),
      pages: rows(pages).map(({ key, ...r }) => ({ page: key, ...r }) satisfies PageRow),
      sitemaps: (sitemaps.sitemap ?? []).map(
        (s): Sitemap => ({
          path: String(s.path ?? ''),
          errors: Number(s.errors) || 0,
          warnings: Number(s.warnings) || 0,
          submitted: ((s.contents as { submitted?: string | number }[] | undefined) ?? []).reduce(
            (sum, c) => sum + (Number(c.submitted) || 0),
            0,
          ),
          pending: s.isPending === true,
          lastDownloaded: typeof s.lastDownloaded === 'string' ? s.lastDownloaded : null,
        }),
      ),
      inspections,
    }
  } catch (error) {
    return {
      error: message(error, 'Search Console'),
      totals: null,
      queries: [],
      pages: [],
      sitemaps: [],
      inspections: [],
    }
  }
}

async function bingCall<T>(config: BingConfig, method: string, endpoints: Endpoints): Promise<T[]> {
  const url = `${endpoints.bing}/${method}?${new URLSearchParams({ siteUrl: config.site, apikey: config.key })}`
  const res = await fetch(url, { headers, signal: timeout() })
  if (res.status === 400 || res.status === 401 || res.status === 403)
    throw new SourceError(
      `Bing refused the API key for ${config.site}. Check BING_WEBMASTER_API_KEY, and that the site is verified in Bing Webmaster Tools (or set BING_WEBMASTER_SITE to its exact address).`,
    )
  if (!res.ok)
    throw new SourceError(
      `Bing Webmaster Tools answered ${res.status}. It will be tried again tomorrow.`,
    )
  return ((await res.json()) as { d?: T[] }).d ?? []
}

export async function fetchBing(
  config: BingConfig,
  { from, endpoints = defaultEndpoints }: { from: string; endpoints?: Endpoints },
): Promise<BingData> {
  try {
    const [queries, pages, crawl] = await Promise.all([
      bingCall<Parameters<typeof sumBing>[0][number]>(config, 'GetQueryStats', endpoints),
      bingCall<Parameters<typeof sumBing>[0][number]>(config, 'GetPageStats', endpoints),
      bingCall<Record<string, unknown>>(config, 'GetCrawlStats', endpoints),
    ])
    const latest = crawl
      .map((c) => ({ c, date: bingDate(c.Date) ?? '' }))
      .sort((a, b) => b.date.localeCompare(a.date))[0]
    return {
      totals: totalsOf(sumBing(queries, from, Infinity)),
      queries: sumBing(queries, from),
      pages: sumBing(pages, from).map(({ query, ...r }) => ({ page: query, ...r })),
      crawl: latest
        ? ({
            date: latest.date,
            inIndex: Number(latest.c.InIndex) || 0,
            crawled: Number(latest.c.CrawledPages) || 0,
            code4xx: Number(latest.c.Code4xx) || 0,
            code5xx: Number(latest.c.Code5xx) || 0,
            blocked: Number(latest.c.BlockedByRobotsTxt) || 0,
            crawlErrors: Number(latest.c.CrawlErrors) || 0,
          } satisfies BingCrawl)
        : null,
    }
  } catch (error) {
    return {
      error: message(error, 'Bing Webmaster Tools'),
      totals: null,
      queries: [],
      pages: [],
      crawl: null,
    }
  }
}

const message = (error: unknown, source: string) =>
  error instanceof SourceError
    ? error.message
    : `${source} couldn’t be reached. It will be tried again tomorrow.`
