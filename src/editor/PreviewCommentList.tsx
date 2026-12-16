'use client'
import { useCallback, useEffect, useState } from 'react'
import type { PreviewComment } from '../lib/preview-comments'

const when = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
type Status = 'open' | 'resolved' | 'all'

export function PreviewCommentList() {
  const [status, setStatus] = useState<Status>('open')
  const [data, setData] = useState<{ comments: PreviewComment[]; next: number | null } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async (which: Status, before?: number) => {
    const params = new URLSearchParams({ status: which })
    if (before) params.set('before', String(before))
    const response = await fetch(`/api/preview-comments?${params}`, { cache: 'no-store' })
    const value = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(value.error || 'Comments could not be loaded.')
    return value as { comments: PreviewComment[]; next: number | null }
  }, [])
  useEffect(() => {
    let cancelled = false
    load(status)
      .then((value) => !cancelled && setData(value))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [load, status])
  const act = async (action: 'resolve' | 'reopen', id: number) => {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/preview-comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id }),
      })
      const value = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(value.error || 'That didn’t work.')
      setData(await load(status))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="dos-activity__tool">
      <div className="dos-activity__filters" role="group" aria-label="Show">
        {(['open', 'resolved', 'all'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className="dos-button"
            aria-pressed={status === value}
            onClick={() => {
              setData(null)
              setStatus(value)
            }}
          >
            {value === 'open' ? 'Open' : value === 'resolved' ? 'Resolved' : 'All'}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!data ? (
        <p aria-live="polite">Loading comments…</p>
      ) : !data.comments.length ? (
        <p>{status === 'open' ? 'No open comments.' : 'No comments yet.'}</p>
      ) : (
        <ol className="dos-activity__list">
          {data.comments.map((c) => (
            <li key={c.id} className={c.resolvedAt ? 'is-undone' : ''}>
              <div className="dos-ai-batch__row">
                <p className="dos-activity__summary">
                  <time dateTime={c.at}>{when(c.at)}</time> {c.mine ? 'You' : c.author} on{' '}
                  <a
                    href={`/preview${c.path === '/' ? '' : c.path}`}
                    target="_blank"
                    rel="noopener"
                  >
                    {c.path === '/' ? 'the home page' : c.path}
                  </a>
                  {c.releaseId && <small> · Preview v{c.releaseId}</small>}
                  {c.resolvedAt && <small> · resolved by {c.resolvedBy}</small>}
                </p>
                {c.canResolve && (
                  <button
                    type="button"
                    className="dos-link-button"
                    disabled={busy}
                    onClick={() => act(c.resolvedAt ? 'reopen' : 'resolve', c.id)}
                  >
                    {c.resolvedAt ? 'Reopen' : 'Resolve'}
                  </button>
                )}
              </div>
              {c.quote && <blockquote className="dos-ai-batch__why">“{c.quote}”</blockquote>}
              <p className="dos-preview-comments__body">{c.body}</p>
            </li>
          ))}
        </ol>
      )}
      {data?.next && (
        <button
          type="button"
          className="dos-button"
          onClick={async () => {
            const more = await load(status, data.next!)
            setData({ comments: [...data.comments, ...more.comments], next: more.next })
          }}
        >
          Show older comments
        </button>
      )}
    </div>
  )
}
