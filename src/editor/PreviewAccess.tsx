'use client'
import { useEffect, useState } from 'react'

type Info = {
  access: 'private' | 'public'
  canManage: boolean
  shareDays: number[]
  defaultShareDays: number
}

async function post(body: object) {
  const res = await fetch('/api/preview-access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(result.error || 'That did not work. Try again.')
  return result
}

// Overview → Preview access: share Preview with people who don't sign in, and (administrators)
// choose whether Preview is private and revoke every share link.
export function PreviewAccess() {
  const [info, setInfo] = useState<Info | null>(null)
  const [days, setDays] = useState(7)
  const [link, setLink] = useState<{ url: string; expires: string } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/preview-access', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((value: Info | null) => {
        if (!value) return
        setInfo(value)
        setDays(value.defaultShareDays)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  if (!info) return null
  async function run(task: () => Promise<string>) {
    setBusy(true)
    setMessage('')
    try {
      setMessage(await task())
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const share = () =>
    run(async () => {
      setLink(await post({ action: 'share', days }))
      return ''
    })
  const setAccess = (access: Info['access']) =>
    run(async () => {
      await post({ action: 'access', access })
      setInfo({ ...info, access })
      return access === 'private'
        ? 'Preview is now private.'
        : 'Preview is now public: anyone with the address can see it.'
    })
  const revoke = () =>
    run(async () => {
      await post({ action: 'revoke' })
      setLink(null)
      return 'Every share link has stopped working. Make a new one to share Preview again.'
    })
  return (
    <section className="dos-publishing dos-preview-access" aria-label="Preview access">
      <h2>Who can see Preview</h2>
      <p>
        {info.access === 'private'
          ? 'Private: people signed in here, and anyone you send a share link to.'
          : 'Public: anyone who knows the address can see Preview and its unpublished images.'}
      </p>
      <div className="dos-publish-actions">
        <label>
          Link lasts{' '}
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            disabled={busy}
          >
            {info.shareDays.map((d) => (
              <option key={d} value={d}>
                {d === 1 ? '1 day' : `${d} days`}
              </option>
            ))}
          </select>
        </label>
        <button className="dos-button" disabled={busy} onClick={() => void share()}>
          Create share link
        </button>
        {info.canManage && (
          <>
            <button className="dos-button" disabled={busy} onClick={() => void revoke()}>
              Revoke all share links
            </button>
            <button
              className="dos-button"
              disabled={busy}
              onClick={() => void setAccess(info.access === 'private' ? 'public' : 'private')}
            >
              {info.access === 'private' ? 'Make Preview public' : 'Make Preview private'}
            </button>
          </>
        )}
      </div>
      {link && (
        <div className="dos-share-link">
          <label>
            Share link
            <input readOnly value={link.url} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <button
            className="dos-button"
            onClick={() =>
              void navigator.clipboard
                ?.writeText(link.url)
                .then(() => setMessage('Link copied.'))
                .catch(() => setMessage('Select the link and copy it.'))
            }
          >
            Copy
          </button>
          <small>
            Works until{' '}
            {new Date(link.expires).toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
            . Anyone with it can see Preview, so send it only to people who should.
          </small>
        </div>
      )}
      <p role="status">{message}</p>
    </section>
  )
}
