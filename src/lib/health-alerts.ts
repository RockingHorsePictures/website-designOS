import type { SiteAudit } from './site-audit'
import type { Crawl } from './audit/crawl'

// Alerts from each Site health run (src/lib/health-runs.ts): what needs a person's attention, each
// with where to fix it. Pure, so the same rules run in the scheduled job, the admin and tests.
//   Facts due for review: an Approved Fact whose review date has passed.
//   Broken links: internal links in the workspace to a path that isn't a page, and links on Live
//     that answer 404 or 410. Each suggests a redirect to the closest page, added in one click.
//   Missing alt text, thin pages and questions clients ask that no page answers.
export const alertKinds = [
  'fact-review',
  'broken-link',
  'missing-alt',
  'thin-page',
  'unanswered',
] as const
export type AlertKind = (typeof alertKinds)[number]
export const alertLabels: Record<AlertKind, [one: string, many: string]> = {
  'fact-review': ['fact due for review', 'facts due for review'],
  'broken-link': ['broken link', 'broken links'],
  // One alert for every image missing one.
  'missing-alt': ['image descriptions missing', 'image descriptions missing'],
  'thin-page': ['thin page', 'thin pages'],
  unanswered: ['unanswered question', 'unanswered questions'],
}
export type Alert = {
  // Stable across runs, so a run can tell which alerts are new.
  key: string
  kind: AlertKind
  title: string
  detail?: string
  // Where to fix it.
  href: string
  // Broken links: a redirect a person can add in one click.
  redirect?: { from: string; to: string }
}
export type BrokenOnLive = { path: string; status: number; from: string[] }
export type DueFact = { id: number; statement: string; reviewAt: string }

const words = (path: string) =>
  path
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1)

// The page a missing path most likely meant: the most words in common, preferring the same
// section (/services/…) and then the shorter path. Null when nothing shares a word.
export function redirectSuggestion(path: string, paths: string[]): string | null {
  const wanted = words(path)
  if (!wanted.length) return null
  const section = path.split('/')[1]
  let best: { path: string; score: number } | null = null
  for (const candidate of paths) {
    if (candidate === path) continue
    const have = new Set(words(candidate))
    const shared = wanted.filter((w) => have.has(w)).length
    if (!shared) continue
    const score =
      shared / Math.max(wanted.length, have.size) +
      (candidate.split('/')[1] === section ? 0.25 : 0) -
      candidate.length / 10_000
    if (!best || score > best.score) best = { path: candidate, score }
  }
  return best?.path ?? null
}

const clip = (text: string, max = 90) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)
const keyOf = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()

export function healthAlerts(input: {
  issues: SiteAudit['issues']
  dueFacts: DueFact[]
  brokenOnLive?: BrokenOnLive[]
  // Paths with a redirect already; they aren't suggested again.
  redirected?: string[]
}): Alert[] {
  const alerts: Alert[] = []
  for (const fact of input.dueFacts)
    alerts.push({
      key: `fact:${fact.id}`,
      kind: 'fact-review',
      title: `Review this fact: “${clip(fact.statement)}”`,
      detail: `Review was due ${fact.reviewAt.slice(0, 10)}.`,
      href: `/admin/collections/approved-facts/${fact.id}`,
    })
  const redirected = new Set(input.redirected ?? [])
  const broken = new Map<string, { from: string[]; admin: string; status?: number }>()
  for (const link of input.issues.broken) {
    const entry = broken.get(link.path) ?? { from: [], admin: link.admin }
    entry.from.push(link.from)
    broken.set(link.path, entry)
  }
  for (const link of input.brokenOnLive ?? []) {
    const entry = broken.get(link.path) ?? { from: [], admin: '/admin/collections/redirects' }
    entry.from.push(...link.from.map((url) => `Live: ${url}`))
    entry.status = link.status
    broken.set(link.path, entry)
  }
  for (const [path, entry] of broken) {
    const to = redirected.has(path) ? null : redirectSuggestion(path, input.issues.paths)
    const from = [...new Set(entry.from)]
    alerts.push({
      key: `link:${path}`,
      kind: 'broken-link',
      title: `Broken link to ${path}${entry.status ? ` (HTTP ${entry.status} on Live)` : ''}`,
      detail: `From ${from.slice(0, 3).join(', ')}${from.length > 3 ? ` and ${from.length - 3} more` : ''}.${to ? ` It may mean ${to}.` : ''}`,
      href: entry.admin,
      ...(to ? { redirect: { from: path, to } } : {}),
    })
  }
  if (input.issues.missingAlt)
    alerts.push({
      key: 'alt',
      kind: 'missing-alt',
      title:
        input.issues.missingAlt === 1
          ? '1 image has no description'
          : `${input.issues.missingAlt} images have no description`,
      detail: 'Describe each one, or mark it decorative.',
      href: '/admin/collections/media',
    })
  for (const page of input.issues.thin)
    alerts.push({
      key: `thin:${page.admin}`,
      kind: 'thin-page',
      title: `${page.target} is thin`,
      detail: `Only about ${page.words} words. Answer engines favour pages that fully answer a question.`,
      href: page.admin,
    })
  for (const question of input.issues.unanswered)
    alerts.push({
      key: `question:${keyOf(question)}`,
      kind: 'unanswered',
      title: `No page answers “${clip(question)}”`,
      detail: 'Answer it in a Key answer or Questions and answers section.',
      href: '/admin/globals/search-profile',
    })
  return alerts
}

// Alerts in this run that the previous run didn't have.
export const newAlerts = (alerts: Alert[], previous: Alert[] | null) => {
  if (!previous) return alerts
  const before = new Set(previous.map((a) => a.key))
  return alerts.filter((a) => !before.has(a.key))
}

// "2 broken links, 1 fact due for review"
export function describeAlerts(alerts: Pick<Alert, 'kind'>[]): string {
  const counts = new Map<AlertKind, number>()
  for (const alert of alerts) counts.set(alert.kind, (counts.get(alert.kind) ?? 0) + 1)
  return alertKinds
    .filter((kind) => counts.get(kind))
    .map((kind) => {
      const n = counts.get(kind)!
      if (kind === 'missing-alt') return alertLabels[kind][0]
      return `${n} ${alertLabels[kind][n === 1 ? 0 : 1]}`
    })
    .join(', ')
}

// Links on Live that answer 404 or 410, and the crawled pages that link to them.
export function brokenOnLive(crawl: Pick<Crawl, 'pages' | 'origin'>): BrokenOnLive[] {
  const status = new Map(crawl.pages.map((p) => [p.url, p.status]))
  const found = new Map<string, Set<string>>()
  for (const page of crawl.pages)
    if (page.status === 200)
      for (const link of page.links.filter((l) => l.internal)) {
        const code = status.get(link.href)
        if (code !== 404 && code !== 410) continue
        const path = new URL(link.href).pathname.replace(/\/+$/, '') || '/'
        const from = found.get(path) ?? new Set<string>()
        from.add(new URL(page.url).pathname || '/')
        found.set(path, from)
      }
  return [...found].map(([path, from]) => ({
    path,
    status: status.get(new URL(path, crawl.origin).href) ?? 404,
    from: [...from],
  }))
}
