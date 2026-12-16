import type { Payload } from 'payload'
import { canEdit } from './roles'
import { scheduledPublish } from './scheduled-publish'
import { siteState } from './site-state'
import {
  monthKey,
  parseMonth,
  postDate,
  type CalendarMonth,
  type CalendarPost,
} from './calendar-dates'

export * from './calendar-dates'

// The content calendar (Admin → Calendar): blog posts on the day they show as published, whether
// each is on Live yet, and the next scheduled publish. People who edit move a post by changing its
// "Publication date shown" (saved through the normal rules, so locks still apply).
export async function calendarMonth(
  payload: Payload,
  user: { role?: string | null } | null,
  key: string,
): Promise<CalendarMonth | null> {
  if (!user || user.role === 'ai') return null
  const { year, month: number } = parseMonth(key)
  const month = monthKey(year, number)
  // A day either side, for timezones; the browser keeps only the month's days.
  const from = Date.UTC(year, number - 1, 1) - 86_400_000
  const to = Date.UTC(year, number, 1) + 86_400_000
  const [found, state, schedule] = await Promise.all([
    payload.find({
      collection: 'posts',
      user: user as never,
      overrideAccess: false,
      limit: 2000,
      depth: 0,
      pagination: false,
      select: { title: true, date: true, publishedAt: true, createdAt: true },
    }),
    siteState(payload),
    scheduledPublish(payload),
  ])
  const since = new Map(state.sinceLive.map((entry) => [entry.key, entry.kind]))
  const posts = (found.docs as Record<string, unknown>[])
    .map((doc) => {
      const placed = postDate(doc as never)
      const time = placed ? new Date(placed.at).getTime() : NaN
      if (!placed || time < from || time >= to) return null
      const kind = since.get(`posts:${doc.id}`)
      return {
        id: Number(doc.id),
        title: String(doc.title || 'Untitled post'),
        ...placed,
        status: kind === 'added' ? 'not-live' : kind === 'changed' ? 'changed' : 'live',
      } satisfies CalendarPost
    })
    .filter((post): post is CalendarPost => Boolean(post))
    .sort((a, b) => a.at.localeCompare(b.at) || a.title.localeCompare(b.title))
  const scheduled = schedule.scheduled
  return {
    month,
    posts,
    scheduled: scheduled ? { at: scheduled.at, release: scheduled.release } : null,
    canMove: canEdit(user),
  }
}
