'use client'
import { useState } from 'react'

// A full page load: the sign-in cookies have just changed, and the admin is another app.
const go = (path: string) => window.location.replace(new URL(path, window.location.origin).href)

type Mode = 'setup' | 'code' | 'continue'

// Posts to /api/users/two-factor (src/cms/auth/two-factor-endpoints.ts), the same endpoint scripts
// use. After setting up, shows the recovery codes once before continuing.
export function TwoFactorForm({
  mode,
  next,
  secret,
  qr,
  email,
}: {
  mode: Mode
  next: string
  secret?: string
  qr?: string
  email?: string
}) {
  const [recovery, setRecovery] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [codes, setCodes] = useState<string[]>([])

  async function submit(form: FormData) {
    setBusy(true)
    setError('')
    const value = String(form.get('code') || '')
    const res = await fetch('/api/users/two-factor', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(recovery ? { recoveryCode: value } : { code: value }),
    })
    const body = await res.json().catch(() => ({}))
    setBusy(false)
    if (res.status === 401) return go('/admin/login')
    if (!res.ok) return setError(body.error || 'That did not work. Try again.')
    if (body.recoveryCodes?.length) return setCodes(body.recoveryCodes)
    go(next)
  }

  async function signOut() {
    await fetch('/api/users/two-factor', { method: 'DELETE', credentials: 'include' })
    go('/admin/login')
  }

  if (codes.length)
    return (
      <div className="setup-form">
        <p className="setup-success">Two-step sign-in is set up.</p>
        <p>
          These recovery codes let you sign in if you lose your phone. Each works once. Save them in
          your password manager or print them: they are not shown again.
        </p>
        <pre className="two-factor-codes" data-testid="recovery-codes">
          {codes.join('\n')}
        </pre>
        <button type="button" onClick={() => go(next)}>
          I have saved them, continue
        </button>
      </div>
    )

  return (
    <form action={submit} className="setup-form">
      {mode === 'setup' && (
        <ol className="setup-list">
          <li>
            Install an authenticator app on your phone, such as Google Authenticator, Microsoft
            Authenticator, 1Password or your phone&rsquo;s built-in password app.
          </li>
          <li>
            Scan this code with it
            {email ? (
              <>
                {' '}
                (it is added as <strong>{email}</strong>)
              </>
            ) : null}
            :
            <span
              className="two-factor-qr"
              role="img"
              aria-label="QR code for your authenticator app"
              dangerouslySetInnerHTML={{ __html: qr || '' }}
            />
            Can&rsquo;t scan it? Enter this key instead:{' '}
            <code data-testid="totp-secret" data-secret={secret}>
              {secret?.match(/.{1,4}/g)?.join(' ')}
            </code>
          </li>
          <li>Enter the six-digit code the app shows.</li>
        </ol>
      )}
      {mode !== 'continue' && (
        <label>
          {recovery ? 'Recovery code' : 'Code from your authenticator app'}
          <input
            name="code"
            required
            autoFocus
            autoComplete="one-time-code"
            {...(recovery
              ? { spellCheck: false, autoCapitalize: 'none' }
              : { inputMode: 'numeric' as const, pattern: '[0-9 ]{6,7}', maxLength: 7 })}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="setup-error">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Checking…' : mode === 'setup' ? 'Turn on two-step sign-in' : 'Continue'}
      </button>
      {mode === 'code' && (
        <button type="button" className="setup-link" onClick={() => setRecovery(!recovery)}>
          {recovery ? 'Use a code from the app instead' : 'Lost your phone? Use a recovery code'}
        </button>
      )}
      <button type="button" className="setup-link" onClick={signOut}>
        Sign out
      </button>
    </form>
  )
}
