import type { Payload } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import {
  aiAssistants,
  counterKeys,
  otherPath,
  p75,
  rating,
  vitalNames,
  type AIAssistant,
  type Device,
  type MeasureEvent,
  type Rating,
  type VitalName,
} from './measure'

// Daily counts for first-party measurement (src/lib/measure.ts) in designos_measurements: one row
// per day, page, kind ('visit' or 'vital') and key ('all', an assistant, or metric:device:bucket).
// Kept 400 days, like Site health history.
export const keepDays = 400
// At most this many pages a day; further new paths count as "other", so the table can't be
// filled with made-up addresses.
export const pathsPerDay = 1000

const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle
const dayOf = (now: Date) => now.toISOString().slice(0, 10)

// The paths already counted today, per instance, refreshed every minute.
let known: { day: string; at: number; paths: Set<string> } | null = null
async function knownPaths(payload: Payload, day: string) {
  if (known && known.day === day && Date.now() - known.at < 60_000) return known.paths
  const { rows } = await db(payload).execute(
    sql`SELECT DISTINCT path FROM designos_measurements WHERE day = ${day}::date`,
  )
  known = { day, at: Date.now(), paths: new Set(rows.map((r) => String(r.path))) }
  return known.paths
}

export async function recordMeasurements(
  payload: Payload,
  events: MeasureEvent[],
  now = new Date(),
) {
  if (!events.length) return
  const day = dayOf(now)
  const paths = await knownPaths(payload, day)
  const counts = new Map<string, { path: string; kind: string; key: string; count: number }>()
  for (const event of events) {
    let path = event.path
    if (!paths.has(path)) {
      if (paths.size >= pathsPerDay) path = otherPath
      else paths.add(path)
    }
    for (const { kind, key } of counterKeys(event)) {
      const id = `${path}\n${kind}\n${key}`
      const row = counts.get(id) ?? { path, kind, key, count: 0 }
      row.count++
      counts.set(id, row)
    }
  }
  const values = sql.join(
    [...counts.values()].map(
      (r) => sql`(${day}::date, ${r.path}, ${r.kind}, ${r.key}, ${r.count})`,
    ),
    sql`, `,
  )
  await db(payload).execute(sql`
    INSERT INTO designos_measurements (day, path, kind, key, count) VALUES ${values}
    ON CONFLICT (day, path, kind, key)
    DO UPDATE SET count = designos_measurements.count + EXCLUDED.count`)
}

export async function pruneMeasurements(payload: Payload, now = new Date()) {
  const before = dayOf(new Date(now.getTime() - keepDays * 86_400_000))
  await db(payload).execute(sql`DELETE FROM designos_measurements WHERE day < ${before}::date`)
}

export type VitalSummary = {
  name: VitalName
  device: Device
  p75: number
  rating: Rating
  samples: number
}
export type MeasureSummary = {
  days: number
  visits: number
  aiVisits: number
  byAssistant: { assistant: AIAssistant; visits: number }[]
  // Pages most visited from AI assistants.
  aiPages: { path: string; visits: number; assistants: Partial<Record<AIAssistant, number>> }[]
  vitals: VitalSummary[]
  // Pages whose LCP, INP or CLS isn't good at the 75th percentile, with enough samples.
  slowPages: { path: string; device: Device; name: VitalName; p75: number; rating: Rating }[]
}
// Fewer samples than this and a page's percentile says little.
export const minSamples = 20

export async function measureSummary(
  payload: Payload,
  days = 28,
  now = new Date(),
): Promise<MeasureSummary> {
  const since = dayOf(new Date(now.getTime() - (days - 1) * 86_400_000))
  const { rows } = await db(payload).execute(sql`
    SELECT path, kind, key, sum(count)::bigint AS count FROM designos_measurements
    WHERE day >= ${since}::date GROUP BY path, kind, key`)
  let visits = 0
  const assistants = new Map<AIAssistant, number>()
  const pages = new Map<string, Partial<Record<AIAssistant, number>>>()
  // metric:device → bucket counts, site-wide and per page.
  const site = new Map<string, Map<number, number>>()
  const perPage = new Map<string, Map<string, Map<number, number>>>()
  for (const row of rows as { path: string; kind: string; key: string; count: string }[]) {
    const count = Number(row.count)
    if (row.kind === 'visit') {
      if (row.key === 'all') visits += count
      else if ((aiAssistants as readonly string[]).includes(row.key)) {
        const assistant = row.key as AIAssistant
        assistants.set(assistant, (assistants.get(assistant) ?? 0) + count)
        const page = pages.get(row.path) ?? {}
        page[assistant] = (page[assistant] ?? 0) + count
        pages.set(row.path, page)
      }
    } else if (row.kind === 'vital') {
      const [name, device, bucket] = row.key.split(':')
      const id = `${name}:${device}`
      const all = site.get(id) ?? new Map<number, number>()
      all.set(Number(bucket), (all.get(Number(bucket)) ?? 0) + count)
      site.set(id, all)
      const byPage = perPage.get(row.path) ?? new Map<string, Map<number, number>>()
      const one = byPage.get(id) ?? new Map<number, number>()
      one.set(Number(bucket), (one.get(Number(bucket)) ?? 0) + count)
      byPage.set(id, one)
      perPage.set(row.path, byPage)
    }
  }
  const vitals: VitalSummary[] = []
  for (const name of vitalNames)
    for (const device of ['phone', 'desktop'] as const) {
      const result = p75(name, site.get(`${name}:${device}`) ?? new Map())
      if (result)
        vitals.push({
          name,
          device,
          p75: result.value,
          rating: rating(name, result.value),
          samples: result.samples,
        })
    }
  const slowPages: MeasureSummary['slowPages'] = []
  for (const [path, byMetric] of perPage) {
    if (path === otherPath) continue
    for (const name of ['LCP', 'INP', 'CLS'] as const)
      for (const device of ['phone', 'desktop'] as const) {
        const result = p75(name, byMetric.get(`${name}:${device}`) ?? new Map())
        if (!result || result.samples < minSamples) continue
        const r = rating(name, result.value)
        if (r !== 'good') slowPages.push({ path, device, name, p75: result.value, rating: r })
      }
  }
  const order = { poor: 0, 'needs-improvement': 1, good: 2 }
  const total = (a: Partial<Record<AIAssistant, number>>) =>
    Object.values(a).reduce((sum, n) => sum + (n ?? 0), 0)
  return {
    days,
    visits,
    aiVisits: [...assistants.values()].reduce((a, b) => a + b, 0),
    byAssistant: aiAssistants
      .map((assistant) => ({ assistant, visits: assistants.get(assistant) ?? 0 }))
      .filter((a) => a.visits > 0)
      .sort((a, b) => b.visits - a.visits),
    aiPages: [...pages]
      .map(([path, by]) => ({ path, visits: total(by), assistants: by }))
      .sort((a, b) => b.visits - a.visits || a.path.localeCompare(b.path))
      .slice(0, 10),
    vitals,
    slowPages: slowPages
      .sort((a, b) => order[a.rating] - order[b.rating] || a.path.localeCompare(b.path))
      .slice(0, 10),
  }
}
