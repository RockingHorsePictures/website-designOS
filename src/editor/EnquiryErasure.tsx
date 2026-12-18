'use client'
import { useState } from 'react'

// Above the enquiries list: delete everything one person sent, when they ask (their right to
// erasure). Find first, then confirm the number.
export function EnquiryErasure() {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [found, setFound] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(confirm: boolean) {
    setBusy(true)
    setMessage('')
    const res = await fetch('/api/form-submissions/from-person', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, confirm }),
    })
    const body = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setMessage(body.error || 'That did not work. Reload and try again.')
    if (!confirm) return setFound(body.count)
    setFound(null)
    setEmail('')
    setMessage(
      `Deleted ${body.deleted} ${body.deleted === 1 ? 'enquiry' : 'enquiries'}. Reload the list to see the change.`,
    )
  }

  if (!open)
    return (
      <div className="dos-erasure">
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          onClick={() => setOpen(true)}
        >
          Delete a person&rsquo;s enquiries
        </button>
        {message && <p role="status">{message}</p>}
      </div>
    )
  return (
    <form
      className="dos-erasure dos-erasure--open"
      aria-label="Delete a person's enquiries"
      onSubmit={(event) => {
        event.preventDefault()
        void send(false)
      }}
    >
      <p>
        <strong>Delete a person&rsquo;s enquiries</strong>
        <br />
        When someone asks you to delete their data, enter the email address they used. Every enquiry
        from it is deleted for good.
      </p>
      <label>
        Their email address
        <input
          type="email"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            setFound(null)
          }}
        />
      </label>
      <div className="dos-erasure-actions">
        {found === null ? (
          <button
            type="submit"
            className="btn btn--style-secondary btn--size-small"
            disabled={busy}
          >
            Find their enquiries
          </button>
        ) : found === 0 ? (
          <span role="status">No enquiries use that address.</span>
        ) : (
          <button
            type="button"
            className="btn btn--style-primary btn--size-small"
            disabled={busy}
            onClick={() => void send(true)}
          >
            Delete {found} {found === 1 ? 'enquiry' : 'enquiries'}
          </button>
        )}
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          onClick={() => {
            setOpen(false)
            setFound(null)
            setEmail('')
          }}
        >
          Cancel
        </button>
      </div>
      {message && <p role="alert">{message}</p>}
    </form>
  )
}
