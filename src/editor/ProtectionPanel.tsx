'use client'
import { useDocumentInfo, useFormModified, useLocale } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useCallback } from 'react'

// Approvals & locks on every record and setting (src/app/api/protection/route.ts). A change
// refreshes the form at once, so locked fields turn read-only and the badges beside their labels
// update (src/editor/LockBadge.tsx). The form must be saved first, so a refresh never drops edits.
type State = 'default' | 'approved' | 'locked'
type Info = {
  fields: { name: string; label: string; value: unknown; defaultValue?: unknown }[]
  policies: Record<string, { state: State; by?: string; at?: string }>
  canApprove: boolean
  // Reviewers approve but don't lock (src/lib/roles.ts).
  canLock?: boolean
  canUnlock: boolean
  updatedAt: string
  // Page and block sections, locked one at a time in the page composer.
  sections?: { name: string; label: string; state: State; by?: string; at?: string }[]
  lockedUses?: { title: string; field: string; href: string }[]
}
const describe: Record<State, string> = {
  default: 'Editable starting point',
  approved: 'Approved — editable',
  locked: 'Locked — read-only until unlocked',
}
export function ProtectionPanel() {
  const { id, collectionSlug, globalSlug } = useDocumentInfo()
  const modified = useFormModified()
  const locale = useLocale()?.code
  const router = useRouter()
  const [info, setInfo] = useState<Info | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const query = new URLSearchParams(
    collectionSlug
      ? { collection: collectionSlug, id: String(id), ...(locale ? { locale } : {}) }
      : { global: globalSlug || '' },
  ).toString()
  const refresh = useCallback(async () => {
    const response = await fetch(`/api/protection?${query}`)
    if (response.ok) setInfo(await response.json())
  }, [query])
  useEffect(() => {
    const controller = new AbortController()
    if (id || globalSlug)
      fetch(`/api/protection?${query}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then((value) => {
          if (value) setInfo(value)
        })
        .catch(() => {})
    return () => controller.abort()
  }, [id, globalSlug, query])
  if (!info) return <p>Save this record to manage approvals and locks.</p>

  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch(`/api/protection?${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, updatedAt: info?.updatedAt }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      await refresh()
      // The record's form reloads with the new locks: read-only fields and badges.
      router.refresh()
      setMessage(done)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save approval.')
    } finally {
      setBusy(false)
    }
  }
  const uses = info.lockedUses || []
  const stateOf = (name: string): State => info.policies[name]?.state || 'default'
  const anyLocked = info.fields.some((field) => stateOf(field.name) === 'locked')
  const anySet = info.fields.some((field) => stateOf(field.name) !== 'default')
  const allLocked = info.fields.every((field) => stateOf(field.name) === 'locked')
  const blocked = busy || !info.canApprove || modified
  const lockedSections = (info.sections || []).filter((section) => section.state === 'locked')
  return (
    <>
      {uses.length > 0 && (
        <div className="dos-locked-uses" role="note">
          <strong>Shown by locked content.</strong> Changes here also change:{' '}
          {uses.map((use, i) => (
            <span key={`${use.href}-${use.field}`}>
              {i > 0 && ', '}
              <a href={use.href}>
                {use.title} ({use.field})
              </a>
            </span>
          ))}
          . Your AI cannot change this, and it cannot be deleted, until that is unlocked.
        </div>
      )}
      <details className="dos-protection" id="approvals">
        <summary>Approvals & locks</summary>
        <p>
          Defaults are editable starting points. Approved values remain editable. Locked values are
          read-only for everyone, people and AI, until someone unlocks them.
          {!info.canUnlock && info.canApprove && anyLocked
            ? ' On this site only administrators can unlock; ask one with “Ask to unlock”.'
            : ''}
        </p>
        {modified && <p className="dos-muted">Save your edits first, then change approvals.</p>}
        {info.canApprove && (
          <div className="dos-policy-all" role="group" aria-label="Whole record">
            <button
              type="button"
              className="dos-button"
              disabled={blocked || allLocked || !info.canLock}
              onClick={() => void send({ all: 'locked' }, 'Every field is locked.')}
            >
              Lock all
            </button>
            <button
              type="button"
              className="dos-button"
              disabled={blocked || (anyLocked && !info.canUnlock)}
              onClick={() => void send({ all: 'approved' }, 'Every field is approved.')}
            >
              Approve all
            </button>
            <button
              type="button"
              className="dos-button"
              disabled={blocked || !anySet || (anyLocked && !info.canUnlock)}
              onClick={() => void send({ all: 'default' }, 'Every approval and lock was removed.')}
            >
              {anyLocked ? 'Unlock all' : 'Clear approvals'}
            </button>
          </div>
        )}
        <div role="status">{message}</div>
        <div className="dos-policy-list">
          {info.fields.map((field) => {
            const policy = info.policies[field.name]
            const state = stateOf(field.name)
            const stuck = state === 'locked' && !info.canUnlock
            return (
              <div className="dos-policy" key={field.name}>
                <div>
                  <strong>{field.label}</strong>
                  <span>{describe[state]}</span>
                  {policy?.by && <small>By {policy.by}</small>}
                </div>
                {stuck ? (
                  <button
                    type="button"
                    className="dos-button"
                    disabled={busy}
                    onClick={() =>
                      void send(
                        { request: field.name },
                        'Asked. Administrators see your request in Locked content.',
                      )
                    }
                  >
                    Ask to unlock
                  </button>
                ) : (
                  <select
                    aria-label={`${field.label} approval`}
                    value={state}
                    disabled={blocked}
                    onChange={(event) =>
                      void send(
                        { field: field.name, state: event.target.value },
                        `“${field.label}”: ${describe[event.target.value as State]}.`,
                      )
                    }
                  >
                    <option value="default">Editable default</option>
                    <option value="approved">Approved</option>
                    <option value="locked" disabled={!info.canLock}>
                      Locked
                    </option>
                  </select>
                )}
              </div>
            )
          })}
        </div>
        {lockedSections.length > 0 && (
          <div className="dos-policy-sections" role="group" aria-label="Locked sections">
            <strong>Locked sections</strong>
            <p>Lock and unlock sections in the page composer, or unlock them here.</p>
            {lockedSections.map((section) => (
              <div className="dos-policy" key={section.name}>
                <div>
                  <strong>{section.label}</strong>
                  {section.by && <small>Locked by {section.by}</small>}
                </div>
                {info.canUnlock ? (
                  <button
                    type="button"
                    className="dos-button"
                    disabled={blocked}
                    onClick={() =>
                      void send(
                        { field: section.name, state: 'default' },
                        `The ${section.label} is unlocked.`,
                      )
                    }
                  >
                    Unlock
                  </button>
                ) : (
                  <button
                    type="button"
                    className="dos-button"
                    disabled={busy}
                    onClick={() =>
                      void send(
                        { request: section.name },
                        'Asked. Administrators see your request in Locked content.',
                      )
                    }
                  >
                    Ask to unlock
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </details>
    </>
  )
}
