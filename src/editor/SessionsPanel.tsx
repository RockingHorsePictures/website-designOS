'use client'
import { useEffect, useState } from 'react'
import { useAuth, useDocumentInfo, useFormFields } from '@payloadcms/ui'

type Session = {
  id: string
  signedInAt: string | null
  expiresAt: string
  device: string
  ip: string | null
  method: 'password' | 'google' | 'setup' | null
  current: boolean
}

// A full page load: the sign-in cookies have just changed, and the admin is another app.
const go = (path: string) => window.location.replace(new URL(path, window.location.origin).href)
const how = { password: ' with a password', google: ' with Google', setup: ' at setup' }

// Signed-in sessions on an account screen: your own, or (for administrators) anyone's. Each can
// be signed out, or all of them at once.
export function SessionsPanel() {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const role = useFormFields(([fields]) => fields.role?.value) as string | undefined
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const own = String(user?.id) === String(id)
  const allowed = own || (user as { role?: string } | null)?.role === 'admin'
  const visible = Boolean(id) && role !== 'ai' && allowed

  // Reloaded after each change (version) by fetching again.
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!visible) return
    let current = true
    fetch(`/api/users/${id}/sessions`, { credentials: 'include' })
      .then(async (res) => ({ ok: res.ok, body: await res.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (!current) return
        if (ok) setSessions(body.sessions || [])
        else setMessage(body.error || 'The sessions could not be loaded.')
      })
    return () => {
      current = false
    }
  }, [visible, id, version])
  if (!visible) return null

  async function end(path: 'end' | 'end-all', data: Record<string, unknown>) {
    setBusy(true)
    setMessage('')
    const res = await fetch(`/api/users/${id}/sessions/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    const body = await res.json().catch(() => ({}))
    setBusy(false)
    if (body.signedOut) return go('/admin/login')
    if (!res.ok) setMessage(body.error || 'That did not work. Reload and try again.')
    setVersion((v) => v + 1)
  }
  // Shown in the reader's own time zone, after the page has loaded.
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const others = (sessions || []).filter((s) => !s.current)

  return (
    <div className="field-type dos-sessions">
      <p>
        <strong>Signed-in sessions</strong>
      </p>
      <p>
        {own
          ? 'Where you are signed in. Sign out anything you do not recognise, then change your password.'
          : 'Where this person is signed in. Sign them out everywhere if their account may have been taken over.'}
      </p>
      {sessions === null ? (
        <p>Loading…</p>
      ) : sessions.length === 0 ? (
        <p>Not signed in anywhere.</p>
      ) : (
        <ul className="dos-session-list">
          {sessions.map((s) => (
            <li key={s.id} data-testid="session">
              <span>
                <strong>{s.device}</strong>
                {s.current && ' · this device'}
                <br />
                <small>
                  Signed in{s.method ? how[s.method] : ''}
                  {s.signedInAt ? ` on ${when.format(new Date(s.signedInAt))}` : ''}
                  {s.ip ? ` from ${s.ip}` : ''}
                </small>
              </span>
              <button
                type="button"
                className="btn btn--style-secondary btn--size-small"
                disabled={busy}
                onClick={() => end('end', { sid: s.id })}
              >
                Sign out
              </button>
            </li>
          ))}
        </ul>
      )}
      {sessions && sessions.length > 0 && (
        <p className="dos-session-actions">
          {own && others.length > 0 && (
            <button
              type="button"
              className="btn btn--style-secondary btn--size-small"
              disabled={busy}
              onClick={() => end('end-all', { keepCurrent: true })}
            >
              Sign out everywhere else
            </button>
          )}
          <button
            type="button"
            className="btn btn--style-secondary btn--size-small"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  own
                    ? 'Sign out everywhere, including here?'
                    : 'Sign this person out everywhere? They can sign in again.',
                )
              )
                void end('end-all', { keepCurrent: false })
            }}
          >
            {own ? 'Sign out everywhere' : 'Sign this person out everywhere'}
          </button>
        </p>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  )
}
