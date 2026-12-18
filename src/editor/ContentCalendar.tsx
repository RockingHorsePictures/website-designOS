'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  dayKey,
  dayToDate,
  monthGrid,
  shiftMonth,
  type CalendarMonth,
  type CalendarPost,
} from '../lib/calendar-dates'

const statusLabels: Record<CalendarPost['status'], string> = {
  live: 'On Live',
  changed: 'Changed since Live',
  'not-live': 'Not on Live yet',
}
const fromLabels: Record<CalendarPost['from'], string> = {
  date: 'publication date shown',
  published: 'first published',
  created: 'created; no date yet',
}
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const monthName = (key: string) =>
  new Date(`${key}-01T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
const dayName = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

export function ContentCalendar({ initialMonth }: { initialMonth: string }) {
  const [month, setMonth] = useState(initialMonth)
  const [data, setData] = useState<CalendarMonth | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [moving, setMoving] = useState<{ id: number; day: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (key: string) => {
    const response = await fetch(`/api/calendar?month=${key}`, { cache: 'no-store' })
    const value = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(value.error || 'The calendar could not be loaded.')
    return value as CalendarMonth
  }, [])
  useEffect(() => {
    let cancelled = false
    load(month)
      .then((value) => !cancelled && setData(value))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [load, month])
  const go = (key: string) => {
    setData(null)
    setMoving(null)
    setMessage('')
    setMonth(key)
    window.history.replaceState(null, '', `?month=${key}`)
  }

  // Posts by day in this person's timezone.
  const byDay = useMemo(() => {
    const days = new Map<string, CalendarPost[]>()
    for (const post of data?.posts ?? []) {
      const day = dayKey(new Date(post.at))
      days.set(day, [...(days.get(day) ?? []), post])
    }
    return days
  }, [data])
  const scheduledDay = data?.scheduled ? dayKey(new Date(data.scheduled.at)) : null
  const today = dayKey(new Date())

  const move = async () => {
    if (!moving) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/posts/${moving.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: dayToDate(moving.day) }),
      })
      const value = await response.json().catch(() => ({}))
      if (!response.ok)
        throw new Error(value.errors?.[0]?.message || value.error || 'The post could not be moved.')
      setMessage(`Moved to ${dayName(moving.day)}. It shows on the site after your next publish.`)
      setMoving(null)
      const target = moving.day.slice(0, 7)
      if (target !== month) go(target)
      else setData(await load(month))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const postItem = (post: CalendarPost) => (
    <li key={post.id} className="dos-calendar__post" data-status={post.status}>
      <a href={`/admin/collections/posts/${post.id}`}>{post.title}</a>
      <small>
        {statusLabels[post.status]}
        {post.from !== 'date' && <> · {fromLabels[post.from]}</>}
      </small>
      {data?.canMove &&
        (moving?.id === post.id ? (
          <span className="dos-calendar__move">
            <label>
              <span className="dos-visually-hidden">New publication date for {post.title}</span>
              <input
                type="date"
                value={moving.day}
                onChange={(event) => setMoving({ id: post.id, day: event.target.value })}
              />
            </label>
            <button
              type="button"
              className="dos-link-button"
              disabled={busy || !moving.day}
              onClick={move}
            >
              Save date
            </button>
            <button type="button" className="dos-link-button" onClick={() => setMoving(null)}>
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="dos-link-button"
            aria-label={`Move ${post.title} to another day`}
            onClick={() => setMoving({ id: post.id, day: dayKey(new Date(post.at)) })}
          >
            Move
          </button>
        ))}
    </li>
  )
  const scheduledItem = (day: string) =>
    scheduledDay === day &&
    data?.scheduled && (
      <p className="dos-calendar__scheduled">
        Site publishes at{' '}
        {new Date(data.scheduled.at).toLocaleTimeString(undefined, {
          hour: '2-digit',
          minute: '2-digit',
        })}{' '}
        (Preview v{data.scheduled.release})
      </p>
    )
  const weeks = monthGrid(month)
  const daysWithSomething = weeks
    .flat()
    .filter((d) => d.inMonth && (byDay.has(d.day) || scheduledDay === d.day))

  return (
    <div className="dos-calendar__tool">
      <div className="dos-calendar__bar">
        <button type="button" className="dos-button" onClick={() => go(shiftMonth(month, -1))}>
          <span aria-hidden="true">‹</span> Previous
        </button>
        <h2 aria-live="polite">{monthName(month)}</h2>
        <button type="button" className="dos-button" onClick={() => go(shiftMonth(month, 1))}>
          Next <span aria-hidden="true">›</span>
        </button>
        {month !== today.slice(0, 7) && (
          <button type="button" className="dos-link-button" onClick={() => go(today.slice(0, 7))}>
            This month
          </button>
        )}
        {data?.canMove && (
          <a className="dos-link-button dos-calendar__new" href="/admin/collections/posts/create">
            New blog post
          </a>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!data ? (
        <p aria-live="polite">Loading the calendar…</p>
      ) : (
        <>
          <table className="dos-calendar__grid">
            <caption className="dos-visually-hidden">Blog posts in {monthName(month)}</caption>
            <thead>
              <tr>
                {weekdays.map((d) => (
                  <th key={d} scope="col">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week[0].day}>
                  {week.map(({ day, inMonth }) => (
                    <td
                      key={day}
                      data-outside={!inMonth || undefined}
                      data-today={day === today || undefined}
                    >
                      <span className="dos-calendar__date">
                        <span className="dos-visually-hidden">{dayName(day)}</span>
                        <span aria-hidden="true">{Number(day.slice(8))}</span>
                      </span>
                      {inMonth && (
                        <>
                          {scheduledItem(day)}
                          {byDay.has(day) && <ul>{byDay.get(day)!.map(postItem)}</ul>}
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="dos-calendar__agenda">
            {daysWithSomething.length ? (
              <ol>
                {daysWithSomething.map(({ day }) => (
                  <li key={day}>
                    <h3>{dayName(day)}</h3>
                    {scheduledItem(day)}
                    {byDay.has(day) && <ul>{byDay.get(day)!.map(postItem)}</ul>}
                  </li>
                ))}
              </ol>
            ) : (
              <p>No posts this month.</p>
            )}
          </div>
          {!data.posts.length && <p className="dos-calendar__empty">No posts this month.</p>}
        </>
      )}
    </div>
  )
}
