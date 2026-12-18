'use client'
import { useState } from 'react'

type Pending = {
  code: string
  label: string
  ip: string | null
  userAgent: string | null
  minutesAgo: number
  replacesConnection: boolean
}

async function post(body: object) {
  const res = await fetch('/api/ai/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(result.error || 'That did not work. Try again.')
  return result
}

// The administrator types the code their own AI tool shows (a link never fills it in), checks
// where the request came from, then connects or declines.
export function ConnectDecision() {
  const [code, setCode] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'allowed' | 'declined'>('idle')
  const [error, setError] = useState('')
  async function run(task: () => Promise<void>) {
    setState('busy')
    setError('')
    try {
      await task()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.')
      setState('idle')
    }
  }
  const review = () =>
    run(async () => {
      setPending(await post({ action: 'review', code }))
      setState('idle')
    })
  const decide = (allow: boolean) =>
    run(async () => {
      await post({ action: 'decide', code: pending!.code, allow })
      setState(allow ? 'allowed' : 'declined')
    })

  if (state === 'allowed')
    return (
      <p className="setup-success" role="status">
        Connected. Your AI tool will finish setting up in a few seconds. Every administrator has
        been told by email. AI edits are off until you allow them on{' '}
        <a href="/admin">Overview → AI editing</a>.
      </p>
    )
  if (state === 'declined')
    return (
      <p className="setup-success" role="status">
        Declined. Nothing was connected.
      </p>
    )
  const alert = error && (
    <p role="alert" className="setup-error">
      {error}
    </p>
  )
  if (!pending)
    return (
      <form
        className="setup-form"
        onSubmit={(event) => {
          event.preventDefault()
          void review()
        }}
      >
        {alert}
        <label htmlFor="connect-code">Code shown by your AI tool</label>
        <input
          id="connect-code"
          name="code"
          autoComplete="off"
          spellCheck={false}
          placeholder="ABCD-2345"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          required
        />
        <button type="submit" disabled={state === 'busy' || code.trim().length < 8}>
          Continue
        </button>
      </form>
    )
  return (
    <div className="setup-form">
      {alert}
      <dl className="setup-facts">
        <dt>Tool</dt>
        <dd>{pending.label}</dd>
        <dt>Requested from</dt>
        <dd>{pending.ip || 'Not known on this server'}</dd>
        <dt>Browser or tool</dt>
        <dd>{pending.userAgent || 'Not given'}</dd>
        <dt>Requested</dt>
        <dd>
          {pending.minutesAgo < 1
            ? 'Less than a minute ago'
            : `${pending.minutesAgo} minute${pending.minutesAgo === 1 ? '' : 's'} ago`}
        </dd>
      </dl>
      <p>
        Only connect a request you started yourself, a moment ago, on your own computer. If someone
        sent you this code, decline it.
      </p>
      {pending.replacesConnection && (
        <p role="note" className="setup-warning">
          <strong>This replaces your current AI connection.</strong> The tool connected now will
          stop working, and AI edits are switched off until you allow them again.
        </p>
      )}
      <button type="button" onClick={() => decide(true)} disabled={state === 'busy'}>
        Connect
      </button>
      <button
        type="button"
        className="setup-secondary"
        onClick={() => decide(false)}
        disabled={state === 'busy'}
      >
        Decline
      </button>
    </div>
  )
}
