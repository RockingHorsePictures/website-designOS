'use client'
import { useCallback, useEffect, useState } from 'react'
import { PreviewAccess } from './PreviewAccess'
import { publicationEvent } from './publication-event'
type State = {
  preview: number | null
  live: number | null
  canPublish: boolean
  liveChangedAt?: string
}
export function PublishingPanel() {
  const [state, setState] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  const refresh = useCallback(async () => {
    const result = await fetch('/api/publication')
    if (result.ok) setState(await result.json())
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/publication', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (value) setState(value)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  // The status bar (StatusBar.tsx) saves Preview and publishes; this panel follows it.
  useEffect(() => {
    const onChange = () => void refresh()
    window.addEventListener(publicationEvent, onChange)
    return () => window.removeEventListener(publicationEvent, onChange)
  }, [refresh])
  async function unpublish() {
    setBusy(true)
    setMessage('')
    try {
      const result = await fetch('/api/publication', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unpublish', expected: state?.live }),
      })
      const body = await result.json()
      if (!result.ok) throw new Error(body.error)
      await refresh()
      window.dispatchEvent(new Event(publicationEvent))
      setMessage('The site now shows the Coming soon page.')
      setConfirm(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to unpublish.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <section className="dos-publishing" aria-label="Site publishing">
        <div>
          <h2>Your site, ready when you are.</h2>
          <p>
            {state?.live
              ? `Live version ${state.live}. Further edits stay in your workspace.`
              : 'Your live URL shows Coming soon until you publish.'}
          </p>
          <p>
            Every edit you save goes one way: <strong>Save to Preview</strong> captures the whole
            site for review, and <strong>Publish to Live</strong> sends that reviewed version to
            visitors. Both are in the bar at the top of every screen, with what changed.
          </p>
        </div>
        {state?.live && (
          <div className="dos-publish-actions">
            <button
              className="dos-button"
              disabled={busy || !state.canPublish}
              onClick={() => setConfirm(true)}
            >
              Unpublish site
            </button>
          </div>
        )}
        {confirm && (
          <div className="dos-publish-confirm">
            <p>
              Replace the live site with Coming soon? Content and previous releases are retained.
            </p>
            <button
              className="dos-button dos-button--primary"
              disabled={busy}
              onClick={() => void unpublish()}
            >
              Confirm unpublish
            </button>
            <button className="dos-button" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        )}
        <p role="status">{message}</p>
      </section>
      <PreviewAccess />
    </>
  )
}
