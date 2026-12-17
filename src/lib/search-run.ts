import type { SiteAuditInput } from './site-audit'
import { docPath } from './page-paths'
import { pageText, strategyLines } from './strategy-check'
import {
  mergeInspections,
  pagesToInspect,
  searchGaps,
  searchWindow,
  type SearchData,
} from './search-data'
import {
  defaultEndpoints,
  fetchBing,
  fetchGoogle,
  type Endpoints,
  type SearchConfig,
} from './search-console'

// Local stand-ins for Google and Bing (scripts/test-search-data.ts, screenshots); ignored in
// production.
export function searchEndpoints(env: Record<string, string | undefined> = process.env): Endpoints {
  const stub = env.SITE_ENV === 'production' ? '' : env.SEARCH_DATA_STUB_ORIGIN?.trim()
  if (!stub) return defaultEndpoints
  return {
    token: `${stub}/token`,
    google: `${stub}/webmasters/v3`,
    inspect: `${stub}/inspect`,
    bing: `${stub}/bing`,
  }
}

// The daily run's search step (src/lib/health-runs.ts): Search Console and Bing for the last 28
// settled days, today's share of page inspections, and the gaps against the Search Strategy and
// the pages' own text. Null when neither is connected.
export async function collectSearchData({
  input,
  previous,
  live,
  origin,
  now,
  config,
  endpoints = defaultEndpoints,
}: {
  input: SiteAuditInput
  previous: SearchData | null
  live: boolean
  origin: string
  now: Date
  config: SearchConfig
  endpoints?: Endpoints
}): Promise<SearchData | null> {
  if (!config.google && !config.bing) return null
  const { from, to } = searchWindow(now)
  const paths: string[] = []
  const texts = []
  for (const [collection, docs] of Object.entries(input.documents) as [
    Parameters<typeof docPath>[0],
    Record<string, unknown>[],
  ][])
    for (const doc of docs) {
      if (doc.includeInSite === false || (doc.seo as { noindex?: boolean } | null)?.noindex)
        continue
      paths.push(docPath(collection, doc))
      texts.push(pageText(doc))
    }
  const before = previous?.google?.inspections ?? []
  const google = config.google
    ? await fetchGoogle(config.google, {
        from,
        to,
        inspect: live ? pagesToInspect(paths, before) : [],
        origin,
        now,
        endpoints,
      })
    : null
  if (google) google.inspections = mergeInspections(paths, before, google.inspections)
  const bing = config.bing ? await fetchBing(config.bing, { from, endpoints }) : null
  const strategy = input.searchProfile as { customerQuestions?: string; topics?: string }
  const settings = input.settings as { companyName?: string }
  return {
    from,
    to,
    google,
    bing,
    gaps: searchGaps({
      google: google?.queries,
      bing: bing?.queries,
      pages: texts,
      questions: strategyLines(strategy.customerQuestions),
      topics: strategyLines(strategy.topics),
      brand: [settings.companyName ?? ''],
    }),
  }
}

export const gapFields = { question: 'customerQuestions', topic: 'topics' } as const
// "Add to Search Strategy" on a search gap: one line added to Questions clients ask or Topics to
// be known for, saved as the person (it appears in the Search Strategy's versions and the
// activity log). Nothing is added unless a person presses the button.
export async function addGapToStrategy(
  payload: import('payload').Payload,
  user: import('payload').TypedUser,
  kind: keyof typeof gapFields,
  text: string,
): Promise<'added' | 'already'> {
  const line = text.replace(/\s+/g, ' ').trim()
  const field = gapFields[kind]
  const profile = (await payload.findGlobal({
    slug: 'search-profile',
    user,
    overrideAccess: false,
    depth: 0,
  })) as unknown as Record<string, string | null | undefined>
  const lines = strategyLines(profile[field])
  if (lines.some((l) => l.toLowerCase() === line.toLowerCase())) return 'already'
  await payload.updateGlobal({
    slug: 'search-profile',
    data: { [field]: [...lines, line].join('\n') },
    user,
    overrideAccess: false,
    depth: 0,
  })
  return 'added'
}
