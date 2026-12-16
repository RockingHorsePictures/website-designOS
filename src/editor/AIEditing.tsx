'use client'
import { useCallback, useEffect, useState } from 'react'

// Overview → AI editing: whether the live AI connection may save drafts, and everything it
// changed since the last Preview, with Undo.
type Change = {
  id: number
  at: string
  action: 'create' | 'update' | 'upload'
  collection: string | null
  global: string | null
  doc_id: string | null
  title: string | null
  locale: string | null
  fields: string[]
  undone_at: string | null
}
type State = {
  connected: boolean
  key: { expiresAt: string | null; expired: boolean; renewSoon: boolean; daysLeft: number } | null
  editingUntil: string | null
  lastChange: string | null
  canManage: boolean
  since: string | null
  changes: Change[]
}
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
const label = (slug: string) => {
  const words = slug.replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
const verbs = { create: 'Added', update: 'Changed', upload: 'Uploaded' }

export function AIEditing() {
  const [state, setState] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  // Undos that would remove what the AI added, waiting for the person to confirm.
  const [confirming, setConfirming] = useState<{ ids: number[]; names: string[] } | null>(null)
  const load = useCallback(async () => {
    const res = await fetch('/api/ai/admin', { cache: 'no-store' })
    if (res.ok) setState(await res.json())
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/ai/admin', { cache: 'no-store', signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => body && setState(body))
      .catch(() => {})
    return () => controller.abort()
  }, [])
  async function act(
    body: Record<string, unknown>,
    done?: (result: Record<string, unknown>) => string,
  ) {
    setBusy(true)
    setMessage('')
    const res = await fetch('/api/ai/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = await res.json().catch(() => ({}))
    setMessage(res.ok ? (done ? done(result) : '') : result.error || 'That did not work.')
    await load()
    setBusy(false)
  }
  // Undo straight away, unless it would remove something the AI added: then ask first.
  const undo = (changes: Change[], confirmDelete = false) => {
    const open = changes.filter((c) => !c.undone_at)
    const adds = open.filter((c) => c.action !== 'update')
    if (adds.length && !confirmDelete)
      return setConfirming({
        ids: open.map((c) => c.id),
        names: adds.map((c) => `“${c.title || c.doc_id}”`),
      })
    setConfirming(null)
    return act({ action: 'undo-many', ids: open.map((c) => c.id), confirmDelete }, (r) => {
      const results = (r.results as { ok: boolean; title: string | null; error?: string }[]) || []
      const failed = results.filter((x) => !x.ok)
      const done = results.length - failed.length
      return [
        done ? `Undid ${done} ${done === 1 ? 'change' : 'changes'}.` : '',
        ...failed.map((x) => `“${x.title || 'A change'}”: ${x.error}`),
      ]
        .filter(Boolean)
        .join(' ')
    })
  }
  if (!state) return null
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const open = (c: Change) =>
    c.global
      ? `/admin/globals/${c.global}`
      : c.action !== 'update' && c.undone_at
        ? null
        : `/admin/collections/${c.collection}/${c.doc_id}`
  return (
    <section className="dos-card dos-ai" aria-labelledby="dos-ai-title">
      <div className="dos-ai-head">
        <h2 id="dos-ai-title">AI editing</h2>
        <span className={`dos-pill ${state.editingUntil ? 'dos-pill--on' : ''}`} role="status">
          {!state.connected
            ? 'Not connected'
            : state.key?.expired
              ? 'Expired'
              : state.editingUntil
                ? `On until ${when(state.editingUntil)}`
                : 'Read-only'}
        </span>
      </div>
      {!state.connected ? (
        <p className="dos-muted">
          Connect your AI coding tool so it can read your website and, when you allow it, save
          drafts here for you to review. In your website&rsquo;s folder, ask your AI to run{' '}
          <code>npm run ai:connect -- live {origin}</code>, then open the link it shows.
        </p>
      ) : (
        <p className="dos-muted">
          {state.editingUntil
            ? 'Your AI can save drafts in this workspace. Nothing is visible to anyone until you Save to Preview, and nothing goes live until you publish.'
            : 'Your AI can read this website. Allow edits when you want it to save drafts here.'}
        </p>
      )}
      {state.connected && state.key && (state.key.expired || state.key.renewSoon) && (
        <div className="dos-ai-renew" role="alert">
          <p>
            {state.key.expired
              ? 'Your AI connection has expired, so your AI cannot read or edit this website.'
              : `Your AI connection stops working in ${state.key.daysLeft} ${state.key.daysLeft === 1 ? 'day' : 'days'}.`}{' '}
            {state.canManage
              ? 'Renew it to keep using it, or let it expire if nobody needs it.'
              : 'Ask an administrator to renew it.'}
          </p>
          {state.canManage && (
            <button
              type="button"
              className="dos-button dos-button--primary"
              disabled={busy}
              onClick={() =>
                act(
                  { action: 'renew' },
                  () => 'Renewed: your AI connection works for 90 more days.',
                )
              }
            >
              Renew for 90 days
            </button>
          )}
        </div>
      )}
      {state.connected && state.key?.expiresAt && !state.key.expired && !state.key.renewSoon && (
        <p className="dos-muted dos-ai-expiry">
          The connection&rsquo;s key works until {when(state.key.expiresAt)}. You will be reminded
          to renew it.
        </p>
      )}
      {state.connected && state.canManage && (
        <div className="dos-ai-actions">
          {[1, 7].map((days) => (
            <button
              key={days}
              type="button"
              className="dos-button"
              disabled={busy}
              onClick={() => act({ action: 'editing', days })}
            >
              Allow edits for {days === 1 ? '1 day' : `${days} days`}
            </button>
          ))}
          {state.editingUntil && (
            <button
              type="button"
              className="dos-button"
              disabled={busy}
              onClick={() => act({ action: 'editing', days: 0 })}
            >
              Turn off
            </button>
          )}
          <button
            type="button"
            className="dos-link-button"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Disconnect your AI? It will need to be approved again.'))
                void act({ action: 'disconnect' })
            }}
          >
            Disconnect
          </button>
        </div>
      )}
      {message && (
        <p className="dos-ai-message" role="status">
          {message}
        </p>
      )}
      {(state.connected || state.changes.length > 0) && (
        <>
          <h3>
            Changes by AI {state.since ? 'since your last Preview' : 'so far'}
            {state.changes.length > 0 && ` (${state.changes.filter((c) => !c.undone_at).length})`}
          </h3>
          <p className="dos-muted">
            <a href="/admin/ai-changes">Review all changes by AI</a>, with their reasons and what
            each field said before and after.
          </p>
          {confirming && (
            <div className="dos-find__confirm" role="group" aria-label="Confirm removal">
              <p>
                Undoing this removes what the AI added: {confirming.names.join(', ')}. Remove{' '}
                {confirming.names.length === 1 ? 'it' : 'them'}?
              </p>
              <button
                type="button"
                className="dos-button dos-button--primary"
                disabled={busy}
                onClick={() =>
                  undo(
                    state.changes.filter((c) => confirming.ids.includes(c.id)),
                    true,
                  )
                }
              >
                Undo and remove
              </button>{' '}
              <button type="button" className="dos-button" onClick={() => setConfirming(null)}>
                Cancel
              </button>
            </div>
          )}
          {state.changes.some((c) => !c.undone_at) && !confirming && (
            <button
              type="button"
              className="dos-button dos-ai-undo-all"
              disabled={busy}
              onClick={() => undo(state.changes)}
            >
              Undo all {state.changes.filter((c) => !c.undone_at).length}
            </button>
          )}
          {state.changes.length === 0 ? (
            <p className="dos-muted">No AI changes since your last Preview.</p>
          ) : (
            <ul className="dos-ai-changes">
              {state.changes.map((c) => {
                const href = open(c)
                const name = c.title || c.doc_id || c.global
                return (
                  <li key={c.id} className={c.undone_at ? 'is-undone' : ''}>
                    <div>
                      <strong>
                        {verbs[c.action]} {label(c.global || c.collection || '')}{' '}
                        {href && !c.undone_at ? <a href={href}>“{name}”</a> : `“${name}”`}
                      </strong>
                      <span>
                        {c.action === 'update' &&
                          c.fields.length > 0 &&
                          `${c.fields.join(', ')} · `}
                        {c.locale && `${c.locale} · `}
                        {when(c.at)}
                        {c.undone_at && ' · undone'}
                      </span>
                    </div>
                    {!c.undone_at && (
                      <button
                        type="button"
                        className="dos-link-button"
                        disabled={busy}
                        onClick={() =>
                          c.action === 'update'
                            ? act({ action: 'undo', id: c.id }, (r) => {
                                const skipped = (r.skipped as string[]) || []
                                return `Undone${skipped.length ? `, except ${skipped.join(', ')} (changed by a person since)` : ''}.`
                              })
                            : undo([c])
                        }
                      >
                        Undo
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
