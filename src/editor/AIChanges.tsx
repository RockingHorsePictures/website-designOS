'use client'
import { useCallback, useEffect, useState } from 'react'
import type { ListedAIChange, UndoResult } from '../lib/ai-live/changes'

type Page = { changes: ListedAIChange[]; next: number | null }
type Batch = { id: string; changes: ListedAIChange[] }
const verbs = { create: 'added', update: 'changed', upload: 'uploaded' } as const
const when = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
// Consecutive changes of one task, newest first.
function batches(changes: ListedAIChange[]): Batch[] {
  const out: Batch[] = []
  for (const change of changes) {
    const id = change.batch_id || `change-${change.id}`
    const last = out[out.length - 1]
    if (last && last.id === id) last.changes.push(change)
    else out.push({ id, changes: [change] })
  }
  return out
}
// What a set of undos would remove: the records the AI added that are still there.
const removals = (changes: ListedAIChange[]) =>
  changes.filter((c) => c.action !== 'update' && !c.undone_at)

export function AIChanges({ kinds, batch }: { kinds: Record<string, string>; batch?: string }) {
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  // Changes waiting for the person to confirm their removal.
  const [confirming, setConfirming] = useState<{ key: string; ids: number[] } | null>(null)

  const load = useCallback(
    async (before?: number) => {
      const query = `${before ? `&before=${before}` : ''}${batch ? `&batch=${encodeURIComponent(batch)}` : ''}`
      const response = await fetch(`/api/ai/admin?all=1${query}`, { cache: 'no-store' })
      const value = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(value.error || 'Changes by AI could not be loaded.')
      return value as Page
    },
    [batch],
  )
  useEffect(() => {
    let cancelled = false
    load()
      .then((value) => !cancelled && setPage(value))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [load])

  const undo = async (ids: number[], confirmDelete: boolean) => {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const response = await fetch('/api/ai/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'undo-many', ids, confirmDelete }),
      })
      const value = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(value.error || 'That could not be undone.')
      const results = value.results as UndoResult[]
      const failed = results.filter((r) => !r.ok)
      const done = results.length - failed.length
      setMessage(
        [
          done ? `Undid ${done} ${done === 1 ? 'change' : 'changes'}.` : '',
          ...failed.map((r) => `“${r.title || 'A change'}”: ${r.error}`),
        ]
          .filter(Boolean)
          .join(' '),
      )
      setConfirming(null)
      setPage(await load())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  // Undo straight away, unless it would remove something: then ask first.
  const ask = (key: string, changes: ListedAIChange[]) => {
    const ids = changes.filter((c) => !c.undone_at).map((c) => c.id)
    if (removals(changes).length) setConfirming({ key, ids })
    else void undo(ids, false)
  }
  const confirmPanel = (key: string, changes: ListedAIChange[]) =>
    confirming?.key === key && (
      <div className="dos-find__confirm" role="group" aria-label="Confirm removal">
        <p>
          Undoing this removes what the AI added:{' '}
          {removals(changes)
            .map((c) => `“${c.title || c.doc_id}”`)
            .join(', ')}
          . Remove {removals(changes).length === 1 ? 'it' : 'them'}?
        </p>
        <button
          type="button"
          className="dos-button dos-button--primary"
          disabled={busy}
          onClick={() => undo(confirming.ids, true)}
        >
          {busy ? 'Undoing…' : 'Undo and remove'}
        </button>{' '}
        <button type="button" className="dos-button" onClick={() => setConfirming(null)}>
          Cancel
        </button>
      </div>
    )

  if (error && !page) return <p role="alert">{error}</p>
  if (!page) return <p aria-live="polite">Loading changes by AI…</p>
  if (!page.changes.length)
    return batch ? (
      <p>
        Nothing in this batch. <a href="/admin/ai-changes">See every change by AI</a>
      </p>
    ) : (
      <p>Your AI connection hasn&rsquo;t changed anything yet.</p>
    )
  return (
    <div className="dos-activity__tool">
      {batch && (
        <p className="dos-ai-batch__filter">
          Showing one batch{page.changes[0]?.batch_name ? `: ${page.changes[0].batch_name}` : ''}.{' '}
          <a href="/admin/ai-changes">See every change by AI</a>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {message && (
        <p role="status" className="dos-ai-message">
          {message}
        </p>
      )}
      <ol className="dos-activity__list">
        {batches(page.changes).map((batch) => {
          const open = batch.changes.filter((c) => !c.undone_at)
          const name = batch.changes[0]?.batch_name
          const task = batch.changes.length > 1 || Boolean(name)
          return (
            <li key={batch.id} className="dos-ai-batch">
              {task && (
                <div className="dos-ai-batch__head">
                  <p>
                    <strong>{name || 'Task'}</strong> · {batch.changes.length}{' '}
                    {batch.changes.length === 1 ? 'change' : 'changes'} ·{' '}
                    <code title="Batch ID">{batch.id}</code>
                  </p>
                  {open.length > 0 && (
                    <button
                      type="button"
                      className="dos-button"
                      disabled={busy}
                      onClick={() => ask(batch.id, open)}
                    >
                      Undo all {open.length}
                    </button>
                  )}
                </div>
              )}
              {task && confirmPanel(batch.id, open)}
              <ol className="dos-ai-batch__changes">
                {batch.changes.map((change) => {
                  const kind = change.global
                    ? 'settings'
                    : (kinds[change.collection || ''] || change.collection || '').toLowerCase()
                  const gone = change.action !== 'update' && change.undone_at
                  const href = gone
                    ? null
                    : change.global
                      ? `/admin/globals/${change.global}`
                      : `/admin/collections/${change.collection}/${change.doc_id}`
                  const key = `change-${change.id}`
                  return (
                    <li key={change.id} className={change.undone_at ? 'is-undone' : ''}>
                      <div className="dos-ai-batch__row">
                        <p className="dos-activity__summary">
                          <time dateTime={change.at}>{when(change.at)}</time> AI{' '}
                          {verbs[change.action]} {kind}{' '}
                          {href ? (
                            <a href={href}>“{change.title || change.doc_id}”</a>
                          ) : (
                            <>“{change.title || change.doc_id}”</>
                          )}
                          {change.locale && <small> ({change.locale.toUpperCase()})</small>}
                          {change.undone_at && <small> · undone by {change.undone_by}</small>}
                        </p>
                        {!change.undone_at && (
                          <button
                            type="button"
                            className="dos-link-button"
                            disabled={busy}
                            onClick={() => ask(key, [change])}
                          >
                            Undo
                          </button>
                        )}
                      </div>
                      {change.rationale && (
                        <p className="dos-ai-batch__why">
                          <span className="dos-visually-hidden">Reason: </span>“{change.rationale}”
                        </p>
                      )}
                      {!task && (
                        <p className="dos-ai-batch__id">
                          Batch{' '}
                          {batch.id.startsWith('single-') ? (
                            <span title={batch.id}>on its own</span>
                          ) : (
                            <code>{batch.id}</code>
                          )}
                        </p>
                      )}
                      {change.diff.length > 0 && (
                        <ul className="dos-activity__changes">
                          {change.diff.map((d, i) => (
                            <li key={i}>
                              <span className="dos-activity__field">{d.field}</span>
                              {d.hidden ? (
                                <em> changed (not shown)</em>
                              ) : (
                                <span className="dos-activity__values">
                                  <del>
                                    <span className="dos-visually-hidden">Before: </span>
                                    {d.before ?? <em>empty</em>}
                                  </del>
                                  <span aria-hidden="true"> → </span>
                                  <ins>
                                    <span className="dos-visually-hidden">After: </span>
                                    {d.after ?? <em>empty</em>}
                                  </ins>
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {confirmPanel(key, [change])}
                    </li>
                  )
                })}
              </ol>
            </li>
          )
        })}
      </ol>
      {page.next && (
        <button
          type="button"
          className="dos-button"
          disabled={busy}
          onClick={async () => {
            const more = await load(page.next!)
            setPage({ changes: [...page.changes, ...more.changes], next: more.next })
          }}
        >
          Show older changes
        </button>
      )}
    </div>
  )
}
