// First-party measurement on Live (owner decision 2026-12-17): Core Web Vitals from real visitors
// and visits that arrive from AI assistants, sent by the page (src/components/site/Measure.tsx)
// to /api/measure and kept only as daily counts per page. No cookies, no identifiers, no IP
// addresses, no full referrers: a visit is reduced to its page, whether it came from an AI
// assistant (and which), and a phone/desktop class. Pure: used by the endpoint, Overview and tests.

export const aiAssistants = ['chatgpt', 'perplexity', 'claude', 'copilot', 'gemini'] as const
export type AIAssistant = (typeof aiAssistants)[number]
export const assistantLabels: Record<AIAssistant, string> = {
  chatgpt: 'ChatGPT',
  perplexity: 'Perplexity',
  claude: 'Claude',
  copilot: 'Copilot',
  gemini: 'Gemini',
}
const assistantHosts: [RegExp, AIAssistant][] = [
  [/(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/, 'chatgpt'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)claude\.ai$/, 'claude'],
  [/(^|\.)copilot\.microsoft\.com$|(^|\.)copilot\.com$/, 'copilot'],
  [/(^|\.)gemini\.google\.com$|(^|\.)bard\.google\.com$/, 'gemini'],
]
const assistantTags: [RegExp, AIAssistant][] = [
  [/chatgpt|openai/, 'chatgpt'],
  [/perplexity/, 'perplexity'],
  [/claude/, 'claude'],
  [/copilot/, 'copilot'],
  [/gemini|bard/, 'gemini'],
]

// The AI assistant a visit came from, by the referring site or its utm_source tag.
export function aiSource(referrer?: string | null, utmSource?: string | null): AIAssistant | null {
  if (referrer)
    try {
      const host = new URL(referrer).hostname.toLowerCase()
      for (const [pattern, name] of assistantHosts) if (pattern.test(host)) return name
    } catch {}
  const tag = (utmSource ?? '').toLowerCase().slice(0, 100)
  if (tag) for (const [pattern, name] of assistantTags) if (pattern.test(tag)) return name
  return null
}

// A page's path as stored: no query or fragment, no trailing slash, lower case, limited
// characters and length. Anything else is counted as "other".
export const otherPath = '(other)'
export function measuredPath(value: unknown): string {
  if (typeof value !== 'string') return otherPath
  const path = value.split(/[?#]/)[0].toLowerCase().replace(/\/+$/, '') || '/'
  if (path.length > 160 || !/^\/[a-z0-9\-/_.~%]*$/.test(path) || /\/\//.test(path)) return otherPath
  if (/^\/(admin|api|editor|preview|workspace-preview|_next)(\/|$)/.test(path)) return otherPath
  return path
}

export const vitalNames = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const
export type VitalName = (typeof vitalNames)[number]
export type Device = 'phone' | 'desktop'
// Google's thresholds: good up to the first, poor from the second.
export const vitalThresholds: Record<VitalName, [good: number, poor: number]> = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
}
// Histogram bucket upper edges; each threshold is an edge, so a percentile's rating is exact.
const msEdges = [
  50, 100, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 1800, 2000, 2500, 3000, 3500,
  4000, 5000, 6000, 8000, 10000, 15000, 30000,
]
const clsEdges = [0.01, 0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1, 2, 5]
export const vitalEdges = (name: VitalName) => (name === 'CLS' ? clsEdges : msEdges)

// The bucket a value falls in; values past the last edge go in the last bucket.
export function bucketOf(name: VitalName, value: number): number {
  const edges = vitalEdges(name)
  const i = edges.findIndex((edge) => value <= edge)
  return i === -1 ? edges.length - 1 : i
}

// The 75th percentile from bucket counts (Google's measure): the upper edge of the bucket
// holding it.
export function p75(name: VitalName, counts: Map<number, number> | Record<number, number>) {
  const entries = (counts instanceof Map ? [...counts] : Object.entries(counts))
    .map(([b, n]) => [Number(b), Number(n)] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => a[0] - b[0])
  const total = entries.reduce((sum, [, n]) => sum + n, 0)
  if (!total) return null
  let seen = 0
  for (const [bucket, n] of entries) {
    seen += n
    if (seen >= total * 0.75) return { value: vitalEdges(name)[bucket], samples: total }
  }
  return null
}

export type Rating = 'good' | 'needs-improvement' | 'poor'
export function rating(name: VitalName, value: number): Rating {
  const [good, poor] = vitalThresholds[name]
  return value <= good ? 'good' : value <= poor ? 'needs-improvement' : 'poor'
}
export const formatVital = (name: VitalName, value: number) =>
  name === 'CLS'
    ? value.toFixed(2)
    : value >= 1000
      ? `${(value / 1000).toFixed(1)} s`
      : `${value} ms`

export type MeasureEvent =
  | { kind: 'visit'; path: string; source: AIAssistant | null }
  | { kind: 'vital'; path: string; name: VitalName; bucket: number; device: Device }

// What the page sends, checked and reduced to what is stored. Unknown or malformed items are
// dropped; at most 20 a request.
export function readBeacon(body: unknown): MeasureEvent[] {
  const items = (body as { events?: unknown } | null)?.events
  if (!Array.isArray(items)) return []
  const events: MeasureEvent[] = []
  for (const item of items.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue
    const e = item as Record<string, unknown>
    const path = measuredPath(e.path)
    if (e.t === 'visit')
      events.push({
        kind: 'visit',
        path,
        source: e.landing === true ? aiSource(str(e.ref), str(e.utm)) : null,
      })
    else if (
      e.t === 'vital' &&
      vitalNames.includes(e.name as VitalName) &&
      typeof e.value === 'number' &&
      Number.isFinite(e.value) &&
      e.value >= 0
    )
      events.push({
        kind: 'vital',
        path,
        name: e.name as VitalName,
        bucket: bucketOf(e.name as VitalName, e.value),
        device: e.device === 'phone' ? 'phone' : 'desktop',
      })
  }
  return events
}
const str = (value: unknown) => (typeof value === 'string' ? value.slice(0, 500) : null)

// How each event is counted: one row per day, page, kind and key. A visit from an assistant
// counts towards all visits and towards that assistant.
export function counterKeys(event: MeasureEvent): { kind: string; key: string }[] {
  if (event.kind === 'vital')
    return [{ kind: 'vital', key: `${event.name}:${event.device}:${event.bucket}` }]
  return [
    { kind: 'visit', key: 'all' },
    ...(event.source ? [{ kind: 'visit', key: event.source }] : []),
  ]
}
