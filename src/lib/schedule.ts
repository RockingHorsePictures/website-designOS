// Scheduled sections: any section can be shown only from a date and time, until one, or both
// (its `schedule` setting). Live drops a section outside its window when it renders; when a
// release goes live, a job is queued for each future start or end so cached Live pages are
// rendered again at that moment (src/lib/schedule-refresh.ts). Pure: used on the server, in
// the composer and in tests.
export type Schedule = { from?: string | null; until?: string | null }
export type ScheduleState = 'before' | 'showing' | 'after'

const time = (value?: string | null) => (value ? Date.parse(value) : Number.NaN)

// Where `now` falls in a schedule. No schedule (or an empty one) is always showing.
export function scheduleState(schedule: Schedule | null | undefined, now: number): ScheduleState {
  const from = time(schedule?.from)
  const until = time(schedule?.until)
  if (!Number.isNaN(from) && now < from) return 'before'
  if (!Number.isNaN(until) && now >= until) return 'after'
  return 'showing'
}
export const isScheduled = (schedule: Schedule | null | undefined) =>
  Boolean(schedule?.from || schedule?.until)

// The schedule of a stored section, if it has one.
export const scheduleOf = (section: unknown): Schedule | null => {
  const props = (section as { props?: { schedule?: unknown } } | null)?.props
  const value = props?.schedule
  return value && typeof value === 'object' ? (value as Schedule) : null
}
export const shownAt = (section: unknown, now: number) =>
  scheduleState(scheduleOf(section), now) === 'showing'

// The time a page is rendered at. A function, so components don't read the clock themselves.
export const renderTime = () => Date.now()

// Every future moment, after `now`, at which any schedule in `value` (a section list, a document
// or a whole release) starts or ends: the soonest `limit` of them, within a year.
export function scheduleEdges(value: unknown, now: number, limit = 50): number[] {
  const edges = new Set<number>()
  const horizon = now + 366 * 86_400_000
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 64) return
    if (Array.isArray(node)) return node.forEach((item) => visit(item, depth + 1))
    for (const [key, item] of Object.entries(node)) {
      if (key === 'schedule' && item && typeof item === 'object' && !Array.isArray(item)) {
        for (const edge of [time((item as Schedule).from), time((item as Schedule).until)])
          if (edge > now && edge <= horizon) edges.add(edge)
      } else visit(item, depth + 1)
    }
  }
  visit(value, 0)
  return [...edges].sort((a, b) => a - b).slice(0, limit)
}

// How a schedule reads in the composer, in the editor's own time zone.
export function describeSchedule(schedule: Schedule | null | undefined, now: number): string {
  if (!isScheduled(schedule)) return ''
  const format = (value: string) =>
    new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const window = [
    schedule?.from && `from ${format(schedule.from)}`,
    schedule?.until && `until ${format(schedule.until)}`,
  ]
    .filter(Boolean)
    .join(' ')
  const state = scheduleState(schedule, now)
  return state === 'before'
    ? `Not shown yet: shown ${window}`
    : state === 'after'
      ? `No longer shown: was shown ${window}`
      : `Shown ${window}`
}
