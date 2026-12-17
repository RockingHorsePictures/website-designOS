'use client'
import { useEffect, useState } from 'react'
import type { ErrorGroup } from '../lib/error-log'

type Summary = { days: number; open: number; errors: number; groups: ErrorGroup[] }
const kinds: Record<string, string> = {
  render: 'Page',
  route: 'API',
  action: 'Form or button',
  proxy: 'Routing',
}
const when = (at: string) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// Server errors on Overview (src/lib/error-log.ts), for editors and administrators: what failed
// in the last 7 days, how often, and where. "Mark fixed" once a fix is live; if it happens
// again it comes back, with a notification. Hidden from other roles.
export function ServerErrors() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  useEffect(() => {
    fetch('/api/errors', { credentials: 'include' })
      .then(async (res) => {
        if (res.status === 403) return setHidden(true)
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || 'Server errors are unavailable.')
        setSummary(body as Summary)
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  async function markFixed(id: number) {
    setBusy(id)
    setError('')
    try {
      const res = await fetch('/api/errors', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'It could not be marked fixed.')
      setSummary(body as Summary)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  if (hidden) return null
  return (
    <section className="dos-panel dos-errors" aria-labelledby="server-errors-title">
      <h2 id="server-errors-title">Server errors</h2>
      <p>
        Errors the site&apos;s server hit in the last 7 days, grouped. Nothing about visitors is
        kept. Tell your developer about any that keep happening; mark one fixed once its fix is
        live.
      </p>
      {error && <p role="alert">{error}</p>}
      {summary && !summary.groups.length && (
        <p className="dos-errors__none">No server errors in the last 7 days.</p>
      )}
      {summary && summary.groups.length > 0 && (
        <>
          <p className="dos-errors__stat">
            <strong>{summary.open}</strong> open ({summary.errors} time
            {summary.errors === 1 ? '' : 's'})
          </p>
          <ul className="dos-errors__list">
            {summary.groups.map((group) => (
              <li key={group.id} className={group.fixedAt ? 'dos-errors__fixed' : undefined}>
                <p className="dos-errors__message">
                  <strong>{group.name}:</strong> {group.message}
                </p>
                <p className="dos-errors__meta">
                  {kinds[group.kind] || group.kind} · {group.path}
                  {group.route && group.route !== group.path ? ` (${group.route})` : ''} ·{' '}
                  {group.count} time{group.count === 1 ? '' : 's'} · last {when(group.lastSeen)}
                  {group.reopenedAt && !group.fixedAt ? ' · came back after being fixed' : ''}
                </p>
                {group.fixedAt ? (
                  <p className="dos-errors__meta">Marked fixed {when(group.fixedAt)}</p>
                ) : (
                  <button
                    type="button"
                    className="dos-button"
                    disabled={busy === group.id}
                    onClick={() => markFixed(group.id)}
                  >
                    {busy === group.id ? 'Marking…' : 'Mark fixed'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
