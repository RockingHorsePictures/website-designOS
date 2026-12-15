'use client'
import { useState } from 'react'
import { useAuth, useDocumentInfo, useFormFields } from '@payloadcms/ui'

// A full page load: the sign-in cookies have just changed, and the admin is another app.
const go = (path: string) => window.location.replace(new URL(path, window.location.origin).href)

// The same text on the server and in the browser (a local date format would differ and break
// hydration).
const setUpOn = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })

// Two-step sign-in on an account screen: whether it is set up, new recovery codes for yourself,
// and a reset for administrators (someone lost their phone).
export function TwoFactorPanel() {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const enabledAt = useFormFields(([fields]) => fields.totpEnabledAt?.value) as string | undefined
  const role = useFormFields(([fields]) => fields.role?.value) as string | undefined
  const [message, setMessage] = useState('')
  const [codes, setCodes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  if (!id || role === 'ai') return null
  const own = String(user?.id) === String(id)
  const admin = (user as { role?: string } | null)?.role === 'admin'

  async function call(path: string) {
    setBusy(true)
    setMessage('')
    const res = await fetch(path, { method: 'POST', credentials: 'include' })
    const body = await res.json().catch(() => ({}))
    setBusy(false)
    return { ok: res.ok, body }
  }

  return (
    <div className="field-type dos-two-factor">
      <p>
        <strong>Two-step sign-in</strong>
      </p>
      <p>
        {enabledAt
          ? `Set up on ${setUpOn.format(new Date(enabledAt))}. Password sign-in also asks for a code from the authenticator app.`
          : 'Not set up yet. It is set up at the next sign-in with a password.'}{' '}
        Sign-in with Google uses Google&rsquo;s own two-step check.
      </p>
      {own && enabledAt && (
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          disabled={busy}
          onClick={async () => {
            const { ok, body } = await call('/api/users/two-factor/recovery-codes')
            if (ok) setCodes(body.recoveryCodes || [])
            else setMessage(body.error || 'New recovery codes could not be made.')
          }}
        >
          Make new recovery codes
        </button>
      )}
      {admin && enabledAt && (
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          disabled={busy}
          onClick={async () => {
            const who = own ? 'your' : 'this person’s'
            if (
              !window.confirm(
                `Reset ${who} two-step sign-in? ${own ? 'You' : 'They'} will be signed out everywhere and set it up again at the next sign-in.`,
              )
            )
              return
            const { ok, body } = await call(`/api/users/${id}/two-factor-reset`)
            if (!ok) return setMessage(body.error || 'Two-step sign-in could not be reset.')
            if (own) go('/admin/login')
            else window.location.reload()
          }}
        >
          Reset two-step sign-in
        </button>
      )}
      {codes.length > 0 && (
        <div className="dos-recovery-codes">
          <p>
            Your new recovery codes. Each works once, if you lose your phone. Keep them somewhere
            safe: they are not shown again, and your old codes no longer work.
          </p>
          <pre>{codes.join('\n')}</pre>
        </div>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  )
}
