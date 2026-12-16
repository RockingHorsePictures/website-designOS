'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PreviewComment } from '@/lib/preview-comments'

// Comments on a Preview page, in the signed-in bar (src/components/site/EditBar.tsx). Select some
// words on the page before opening it to quote them.
const when = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

export function PreviewComments() {
  const [comments, setComments] = useState<PreviewComment[] | null>(null)
  const [open, setOpen] = useState(false)
  const [quote, setQuote] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showResolved, setShowResolved] = useState(false)
  const selection = useRef('')
  const panel = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const response = await fetch(
      `/api/preview-comments?${new URLSearchParams({ path: location.pathname })}`,
      { cache: 'no-store', credentials: 'same-origin' },
    ).catch(() => null)
    if (response?.ok) setComments((await response.json()).comments)
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0)
    return () => clearTimeout(timer)
  }, [load])
  useEffect(() => {
    if (!open) return
    const key = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [open])

  const send = async (input: Record<string, unknown>) => {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/preview-comments', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const value = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(value.error || 'That didn’t work. Try again.')
      await load()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  if (!comments) return null
  const openOnes = comments.filter((c) => !c.resolvedAt)
  const resolved = comments.filter((c) => c.resolvedAt)
  const item = (c: PreviewComment) => (
    <li key={c.id} className={c.resolvedAt ? 'is-resolved' : ''}>
      <p className="dos-comments__meta">
        <strong>{c.mine ? 'You' : c.author}</strong> · <time dateTime={c.at}>{when(c.at)}</time>
        {c.releaseId && <> · Preview v{c.releaseId}</>}
      </p>
      {c.quote && <blockquote>“{c.quote}”</blockquote>}
      <p className="dos-comments__body">{c.body}</p>
      {c.resolvedAt && <p className="dos-comments__meta">Resolved by {c.resolvedBy}</p>}
      <p className="dos-comments__actions">
        {c.canResolve && (
          <button
            type="button"
            disabled={busy}
            onClick={() => send({ action: c.resolvedAt ? 'reopen' : 'resolve', id: c.id })}
          >
            {c.resolvedAt ? 'Reopen' : 'Resolve'}
          </button>
        )}
        {c.canDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm('Delete this comment?')) void send({ action: 'delete', id: c.id })
            }}
          >
            Delete
          </button>
        )}
      </p>
    </li>
  )
  return (
    <>
      <button
        type="button"
        className="dos-edit-bar__button"
        aria-expanded={open}
        aria-controls="dos-comments"
        // Read the selection before the click moves focus.
        onPointerDown={() => (selection.current = String(window.getSelection() || '').trim())}
        onClick={() => {
          if (!open) setQuote(selection.current || String(window.getSelection() || '').trim())
          setOpen(!open)
        }}
      >
        Comments{openOnes.length ? ` (${openOnes.length})` : ''}
      </button>
      {open && (
        <div
          id="dos-comments"
          ref={panel}
          className="dos-comments"
          role="region"
          aria-label="Comments on this page"
        >
          <div className="dos-comments__head">
            <h2>Comments on this page</h2>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <p className="dos-comments__note">
            Only people signed in to the admin see these. Select words on the page before opening
            Comments to quote them.
          </p>
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              if (await send({ action: 'add', path: location.pathname, body, quote })) {
                setBody('')
                setQuote('')
              }
            }}
          >
            {quote && (
              <p className="dos-comments__quote">
                <span>About: “{quote.length > 120 ? `${quote.slice(0, 120)}…` : quote}”</span>
                <button type="button" onClick={() => setQuote('')}>
                  Don’t quote
                </button>
              </p>
            )}
            <label htmlFor="dos-comment-body">Your comment</label>
            <textarea
              id="dos-comment-body"
              value={body}
              maxLength={2000}
              rows={3}
              onChange={(event) => setBody(event.target.value)}
            />
            {error && <p role="alert">{error}</p>}
            <button type="submit" className="dos-comments__send" disabled={busy || !body.trim()}>
              {busy ? 'Saving…' : 'Add comment'}
            </button>
          </form>
          {openOnes.length ? (
            <ol className="dos-comments__list">{openOnes.map(item)}</ol>
          ) : (
            <p className="dos-comments__note">No open comments on this page.</p>
          )}
          {resolved.length > 0 && (
            <>
              <button
                type="button"
                className="dos-comments__toggle"
                aria-expanded={showResolved}
                onClick={() => setShowResolved(!showResolved)}
              >
                {showResolved ? 'Hide' : 'Show'} {resolved.length} resolved
              </button>
              {showResolved && <ol className="dos-comments__list">{resolved.map(item)}</ol>}
            </>
          )}
        </div>
      )}
    </>
  )
}
