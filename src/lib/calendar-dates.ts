// Dates for the content calendar (src/lib/content-calendar.ts), shared with the browser: no
// server imports here.
export type CalendarPost = {
  id: number
  title: string
  // When it shows as published. The browser places it on a day in the person's own timezone.
  at: string
  // Where the day comes from: the date set on the post, when it first went live, or when it was made.
  from: 'date' | 'published' | 'created'
  status: 'live' | 'changed' | 'not-live'
}
export type CalendarMonth = {
  month: string // YYYY-MM
  posts: CalendarPost[]
  scheduled: { at: string; release: number } | null
  canMove: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')
export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export function parseMonth(value: string | null | undefined, today = new Date()) {
  const match = /^(\d{4})-(\d{2})$/.exec(value || '')
  const year = match ? Number(match[1]) : today.getFullYear()
  const month = match ? Number(match[2]) : today.getMonth() + 1
  if (month < 1 || month > 12 || year < 1970 || year > 2200)
    return { year: today.getFullYear(), month: today.getMonth() + 1 }
  return { year, month }
}
export const monthKey = (year: number, month: number) => `${year}-${pad(month)}`
export function shiftMonth(key: string, by: number) {
  const { year, month } = parseMonth(key)
  const date = new Date(year, month - 1 + by, 1)
  return monthKey(date.getFullYear(), date.getMonth() + 1)
}

// The weeks shown for a month, Monday first, padded with the days around it.
export function monthGrid(key: string) {
  const { year, month } = parseMonth(key)
  const first = new Date(year, month - 1, 1)
  const start = new Date(first)
  start.setDate(1 - ((first.getDay() + 6) % 7))
  const weeks: { day: string; inMonth: boolean }[][] = []
  const cursor = new Date(start)
  do {
    const week = []
    for (let i = 0; i < 7; i++) {
      week.push({ day: dayKey(cursor), inMonth: cursor.getMonth() === month - 1 })
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
  } while (cursor.getMonth() === month - 1)
  return weeks
}

// When a post shows as published (src/components/site/Blog.tsx uses the same order).
export function postDate(post: {
  date?: string | null
  publishedAt?: string | null
  createdAt?: string | null
}) {
  const value = post.date || post.publishedAt || post.createdAt
  if (!value || Number.isNaN(new Date(value).getTime())) return null
  return {
    at: new Date(value).toISOString(),
    from: (post.date ? 'date' : post.publishedAt ? 'published' : 'created') as CalendarPost['from'],
  }
}
// The moment a chosen day is saved as: midday in the person's timezone, so it stays that day.
export const dayToDate = (day: string) => new Date(`${day}T12:00:00`).toISOString()
