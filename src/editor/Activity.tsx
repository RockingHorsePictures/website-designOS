'use client'
import { useEffect, useState } from 'react'
import type { ActivityEntry } from '../lib/activity'

type Page = { entries: ActivityEntry[]; next: number | null; people: string[] }
const verbs = { created: 'added', changed: 'changed', deleted: 'deleted' } as const
const when = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

export function Activity({ kinds, initial }: { kinds: Record<string, string>; initial: string }) {
  const [filters, setFilters] = useState(() => new URLSearchParams(initial))
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [more, setMore] = useState(false)
  const query = filters.toString()

  useEffect(() => {
    let cancelled = false
    fetch(`/api/activity?${query}`, { credentials: 'same-origin' })
      .then(async (response) => {
        const value = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(value.error || 'The activity log could not be loaded.')
        if (!cancelled) {
          setPage(value as Page)
          setError('')
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [query])

  const loadMore = async () => {
    if (!page?.next) return
    setMore(true)
    try {
      const params = new URLSearchParams(query)
      params.set('before', String(page.next))
      const response = await fetch(`/api/activity?${params}`, { credentials: 'same-origin' })
      const value = (await response.json()) as Page
      setPage({ ...value, entries: [...page.entries, ...value.entries] })
    } catch {
      setError('More activity could not be loaded.')
    } finally {
      setMore(false)
    }
  }
  const filter = (key: string, value: string | null) => {
    const next = new URLSearchParams(filters)
    if (value) next.set(key, value)
    else next.delete(key)
    setFilters(next)
    setPage(null)
    window.history.replaceState(null, '', `?${next}`)
  }
  const record = filters.get('global')
    ? kinds[`global:${filters.get('global')}`]
    : filters.get('collection') && filters.get('id')
      ? `${kinds[filters.get('collection')!] || filters.get('collection')} #${filters.get('id')}`
      : null

  return (
    <div className="dos-activity__tool">
      <div className="dos-activity__filters">
        <label>
          Person{' '}
          <select
            value={filters.get('actor') || ''}
            onChange={(e) => filter('actor', e.target.value || null)}
          >
            <option value="">Everyone</option>
            {(page?.people || []).map((person) => (
              <option key={person} value={person}>
                {person}
              </option>
            ))}
          </select>
        </label>
        {record && (
          <p>
            Showing <strong>{record}</strong> only.{' '}
            <button
              type="button"
              className="dos-link-button"
              onClick={() => {
                const next = new URLSearchParams(filters)
                for (const key of ['collection', 'id', 'global']) next.delete(key)
                setFilters(next)
                setPage(null)
                window.history.replaceState(null, '', `?${next}`)
              }}
            >
              Show everything
            </button>
          </p>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!page && !error && <p aria-live="polite">Loading activity…</p>}
      {page && !page.entries.length && <p>Nothing has been changed yet.</p>}
      {page && page.entries.length > 0 && (
        <ol className="dos-activity__list">
          {page.entries.map((entry) => {
            const kind = entry.global
              ? 'settings'
              : (kinds[entry.collection || ''] || entry.collection || '').toLowerCase()
            const href =
              entry.action === 'deleted'
                ? null
                : entry.global
                  ? `/admin/globals/${entry.global}`
                  : `/admin/collections/${entry.collection}/${entry.docId}`
            return (
              <li key={entry.id}>
                <p className="dos-activity__summary">
                  <time dateTime={entry.at}>{when(entry.at)}</time> <strong>{entry.actor}</strong>{' '}
                  {verbs[entry.action]} {kind}{' '}
                  {href ? <a href={href}>“{entry.title}”</a> : <>“{entry.title}”</>}
                  {entry.locale && <small> ({entry.locale.toUpperCase()})</small>}
                </p>
                {entry.changes.length > 0 && (
                  <ul className="dos-activity__changes">
                    {entry.changes.map((change, i) => (
                      <li key={i}>
                        <span className="dos-activity__field">{change.field}</span>
                        {change.hidden ? (
                          <em> changed (not shown)</em>
                        ) : (
                          <span className="dos-activity__values">
                            <del>
                              <span className="dos-visually-hidden">Before: </span>
                              {change.before ?? <em>empty</em>}
                            </del>
                            <span aria-hidden="true"> → </span>
                            <ins>
                              <span className="dos-visually-hidden">After: </span>
                              {change.after ?? <em>empty</em>}
                            </ins>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {page?.next && (
        <button type="button" className="dos-button" onClick={loadMore} disabled={more}>
          {more ? 'Loading…' : 'Show older activity'}
        </button>
      )}
    </div>
  )
}
