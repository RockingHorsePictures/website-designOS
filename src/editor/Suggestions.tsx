'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { useDocumentInfo, useFormModified, useLocale } from '@payloadcms/ui'
import { kindLabels, type SuggestKind, type Suggestion } from '../lib/ai/suggest-labels'
import { localeLabel } from '../lib/locales'

// AI suggestions (src/lib/ai/suggest.ts): the "AI suggestions" panel under Page check, and the
// Suggest buttons beside Search title and description. Nothing changes until the person accepts
// one. Accepting saves it as a draft through the AI change log (Overview → Changes by AI, with
// Undo); the page then reloads to show it, and Save makes it the record's current version. With
// AI off, out of budget or failing, editing by hand works as usual.

type Status = { enabled: boolean; allowed: boolean; languages: string[] }
type Fact = { id: number; statement: string }
let statusRequest: Promise<Status | null> | null = null
const loadStatus = () =>
  (statusRequest ??= fetch('/api/ai-suggest', { credentials: 'include' })
    .then((res) => (res.ok ? (res.json() as Promise<Status>) : null))
    .catch(() => null))
function useStatus() {
  const [status, setStatus] = useState<Status | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    loadStatus().then((s) => live && setStatus(s))
    return () => {
      live = false
    }
  }, [])
  return status
}

// What is left to review, in the panel and beside the fields, survives the reload after Accept:
// each list registers itself, Accept stores them all, and each takes its own back on load.
const storeKey = (collection: string, id: string | number) => `dos-suggestions:${collection}:${id}`
type Stored = {
  items: Suggestion[]
  facts: Fact[]
  message: string
  messageFor: string
  at: number
}
const lists = new Map<string, () => { items: Suggestion[]; facts: Fact[] }>()

function useSuggestions(kinds: SuggestKind[]) {
  const { id, collectionSlug, data } = useDocumentInfo()
  const { code: locale } = useLocale()
  const modified = useFormModified()
  const [items, setItems] = useState<Suggestion[]>([])
  const [facts, setFacts] = useState<Fact[]>([])
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const mine = (s: Suggestion) => kinds.includes(s.kind)
  const kindKey = kinds.join()
  const list = useId()
  const current = useRef({ items, facts })
  useEffect(() => {
    current.current = { items, facts }
  })
  useEffect(() => {
    lists.set(list, () => current.current)
    return () => {
      lists.delete(list)
    }
  }, [list])

  useEffect(() => {
    if (!id || !collectionSlug) return
    const key = storeKey(collectionSlug, id)
    const stored = sessionStorage.getItem(key)
    if (!stored) return
    try {
      const saved = JSON.parse(stored) as Stored
      // Only straight after an Accept, not on a later visit.
      if (!(Date.now() - saved.at < 120_000)) return sessionStorage.removeItem(key)
      const wanted = kindKey.split(',')
      const restored = saved.items.filter((s) => wanted.includes(s.kind))
      const note = saved.messageFor === kindKey ? saved.message : ''
      if (!restored.length && !note) return
      // eslint-disable-next-line react-hooks/set-state-in-effect -- session storage is only readable after mount.
      setItems(restored)
      setFacts(saved.facts)
      setMessage(note)
      const rest = saved.items.filter((s) => !wanted.includes(s.kind))
      if (rest.length || (saved.message && !note))
        sessionStorage.setItem(
          key,
          JSON.stringify({ ...saved, items: rest, message: note ? '' : saved.message }),
        )
      else sessionStorage.removeItem(key)
    } catch {
      sessionStorage.removeItem(key)
    }
  }, [id, collectionSlug, kindKey])

  async function ask(kind: SuggestKind, targetLocale?: string) {
    setBusy(kind)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/ai-suggest', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'suggest',
          collection: collectionSlug,
          id,
          kind,
          locale,
          targetLocale,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(body.error || 'Suggestions are unavailable right now. You can still edit by hand.')
        return
      }
      const found = (body.suggestions ?? []) as Suggestion[]
      setItems((now) => [...now.filter((s) => s.kind !== kind), ...found])
      setFacts((now) => [...now, ...((body.facts ?? []) as Fact[])])
      if (!found.length)
        setMessage(
          body.refused
            ? 'The AI declined this request. You can still edit by hand.'
            : `No ${kindLabels[kind].toLowerCase()} suggestions for this record.`,
        )
    } catch {
      setError('Suggestions are unavailable right now. You can still edit by hand.')
    } finally {
      setBusy('')
    }
  }

  async function accept(s: Suggestion) {
    if (modified) {
      setError('Save your changes first, then accept the suggestion.')
      return
    }
    setBusy('accept')
    setError('')
    try {
      const res = await fetch('/api/ai-suggest', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'accept',
          collection: collectionSlug,
          id,
          locale,
          suggestion: s,
          expectedUpdatedAt: data?.updatedAt,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(
          res.status === 409 && /changed since you read it/.test(String(body.error))
            ? 'Someone saved this record since you opened it. Reload the page, then accept again.'
            : body.error || 'That suggestion could not be saved.',
        )
        return
      }
      const open = [...lists.values()].map((get) => get())
      sessionStorage.setItem(
        storeKey(collectionSlug!, id!),
        JSON.stringify({
          items: open.flatMap((o) => o.items).filter((item) => item !== s),
          facts: open.flatMap((o) => o.facts),
          message:
            'Saved as a draft. Save makes it this record’s current version; Overview → Changes by AI can undo it.',
          messageFor: kindKey,
          at: Date.now(),
        } satisfies Stored),
      )
      window.location.reload()
    } catch {
      setError('That suggestion could not be saved. You can still edit by hand.')
    } finally {
      setBusy('')
    }
  }

  return {
    id,
    items: items.filter(mine),
    facts,
    busy,
    message,
    error,
    ask,
    accept,
    reject: (s: Suggestion) => setItems((now) => now.filter((item) => item !== s)),
  }
}

const verdicts = {
  supported: 'Supported by an approved fact',
  unsupported: 'Not supported by an approved fact',
  prohibited: 'A prohibited claim',
} as const

function SuggestionItem({
  s,
  facts,
  busy,
  onAccept,
  onReject,
}: {
  s: Suggestion
  facts: Fact[]
  busy: boolean
  onAccept: () => void
  onReject: () => void
}) {
  const cited = s.factIds
    .map((id) => facts.find((f) => f.id === id) ?? { id, statement: '' })
    .filter((f, i, all) => all.findIndex((o) => o.id === f.id) === i)
  return (
    <li className="dos-suggestion" data-verdict={s.verdict}>
      <p className="dos-suggestion-kind">
        {kindLabels[s.kind]}
        {s.kind === 'translate' ? ` · ${localeLabel(s.locale)}` : ''}
        {s.verdict ? ` · ${verdicts[s.verdict]}` : ''}
      </p>
      {s.kind === 'faq' ? (
        <>
          <p className="dos-suggestion-text">{s.text}</p>
          <p>{s.detail}</p>
        </>
      ) : s.kind === 'links' ? (
        <p className="dos-suggestion-text">
          Link to “{s.text}”{s.detail ? ` with the words “${s.detail}”` : ''}
        </p>
      ) : s.kind === 'claims' ? (
        <>
          <blockquote>{s.before}</blockquote>
          {s.verdict !== 'supported' ? (
            <p>
              {s.detail ? `Suggested rewrite: ${s.detail}` : 'Suggested: remove this sentence.'}
            </p>
          ) : null}
        </>
      ) : (
        <p className="dos-suggestion-text">{s.text}</p>
      )}
      {s.reason ? <p className="dos-suggestion-why">{s.reason}</p> : null}
      {cited.length ? (
        <div className="dos-suggestion-facts">
          <p>Based on approved facts:</p>
          <ul>
            {cited.map((f) => (
              <li key={f.id}>
                <a
                  href={`/admin/collections/approved-facts/${f.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Fact #{f.id}
                </a>
                {f.statement ? `: ${f.statement}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="dos-suggestion-actions">
        {s.action ? (
          <button
            type="button"
            className="dos-button dos-button--primary"
            disabled={busy}
            onClick={onAccept}
          >
            {s.action}
          </button>
        ) : (
          <span className="dos-suggestion-note">
            {s.kind === 'links'
              ? 'Add this link in the page’s text.'
              : 'Make this change yourself.'}
          </span>
        )}
        <button type="button" className="dos-fix" disabled={busy} onClick={onReject}>
          Dismiss
        </button>
      </div>
    </li>
  )
}

function Results({ state }: { state: ReturnType<typeof useSuggestions> }) {
  return (
    <>
      <div role="status" aria-live="polite" className="dos-suggestion-status">
        {state.busy && state.busy !== 'accept'
          ? 'Asking the AI…'
          : state.busy
            ? 'Saving…'
            : state.message}
      </div>
      {state.error ? (
        <p role="alert" className="dos-suggestion-error">
          {state.error}
        </p>
      ) : null}
      {state.items.length ? (
        <ul className="dos-suggestions-list">
          {state.items.map((s, i) => (
            <SuggestionItem
              key={`${s.kind}-${s.field}-${s.ref ?? ''}-${i}`}
              s={s}
              facts={state.facts}
              busy={Boolean(state.busy)}
              onAccept={() => state.accept(s)}
              onReject={() => state.reject(s)}
            />
          ))}
        </ul>
      ) : null}
    </>
  )
}

const panelKinds: SuggestKind[] = ['faq', 'links', 'schema', 'claims', 'translate']

export function SuggestionsPanel() {
  const status = useStatus()
  const state = useSuggestions(panelKinds)
  const { code: locale } = useLocale()
  const heading = useId()
  const others = (status?.languages ?? []).filter((l) => l !== locale)
  const [target, setTarget] = useState('')
  const language = others.includes(target) ? target : (others[0] ?? '')
  if (status === null || (status && !status.allowed)) return null
  return (
    <section className="dos-suggestions" aria-labelledby={heading}>
      <h3 id={heading}>AI suggestions</h3>
      {!state.id ? (
        <p>Save this record first, then ask for suggestions.</p>
      ) : status === undefined ? (
        <p>Checking…</p>
      ) : !status.enabled ? (
        <p>AI suggestions are off on this site. Editing by hand works as usual.</p>
      ) : (
        <>
          <p>
            Ideas from the AI, based on this record, your Search Strategy and verified Approved
            Facts. Nothing changes until you accept one. Accepted suggestions are saved as a draft
            that you can undo from Overview → Changes by AI; nothing is published. Search title and
            description have their own Suggest buttons.
          </p>
          <div className="dos-suggestions-ask">
            {(['faq', 'links', 'schema', 'claims'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className="dos-button"
                disabled={Boolean(state.busy)}
                onClick={() => state.ask(kind)}
              >
                {kindLabels[kind]}
              </button>
            ))}
            {others.length ? (
              <span className="dos-suggestions-translate">
                <label>
                  <span>Translate into</span>
                  <select value={language} onChange={(e) => setTarget(e.target.value)}>
                    {others.map((l) => (
                      <option key={l} value={l}>
                        {localeLabel(l)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="dos-button"
                  disabled={Boolean(state.busy) || !language}
                  onClick={() => state.ask('translate', language)}
                >
                  Translate
                </button>
              </span>
            ) : null}
          </div>
          <Results state={state} />
        </>
      )}
    </section>
  )
}

// Beside Search title and Search description.
export function SuggestButton({ kind }: { kind: 'title' | 'description' }) {
  const status = useStatus()
  const state = useSuggestions([kind])
  if (!status?.enabled || !status.allowed || !state.id) return null
  return (
    <div className="dos-suggest-field">
      <button
        type="button"
        className="dos-fix"
        disabled={Boolean(state.busy)}
        onClick={() => state.ask(kind)}
        aria-label={kind === 'title' ? 'Suggest a title' : 'Suggest a description'}
      >
        Suggest
      </button>
      <Results state={state} />
    </div>
  )
}
