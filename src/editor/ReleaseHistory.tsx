'use client'
import { useCallback, useEffect, useState } from 'react'
import { publicationEvent } from './publication-event'

// Release history on Overview: every saved version of the site, newest first, with which is the
// Preview and which is Live. Any version can become the Preview again, or go back on Live (a
// rollback). Nothing is deleted: the version replaced stays here.
type Release = {
  id: number
  at: string
  by: string
  designosVersion: string | null
  preview: boolean
  live: boolean
}
type History = {
  releases: Release[]
  preview: number | null
  live: number | null
  page: number
  hasNextPage: boolean
  canPublish: boolean
}

const when = (at: string) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function ReleaseHistory() {
  const [history, setHistory] = useState<History | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState<number | null>(null)
  const load = useCallback(async (page = 1) => {
    const response = await fetch(`/api/publication/history?page=${page}`).catch(() => null)
    if (!response?.ok) return
    const next: History = await response.json()
    if ('codePreview' in next) return
    setHistory((previous) =>
      page > 1 && previous ? { ...next, releases: [...previous.releases, ...next.releases] } : next,
    )
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/publication/history', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => value && !value.codePreview && setHistory(value))
      .catch(() => {})
    const again = () => void load()
    window.addEventListener(publicationEvent, again)
    return () => {
      controller.abort()
      window.removeEventListener(publicationEvent, again)
    }
  }, [load])
  if (!history || !history.releases.length) return null

  async function run(action: 'use-as-preview' | 'restore', release: number) {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/publication', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          release,
          expected: action === 'restore' ? history?.live : history?.preview,
        }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error)
      setConfirm(null)
      setMessage(
        action === 'restore'
          ? `Live is back to version ${release}.`
          : `Version ${release} is now the Preview.`,
      )
      window.dispatchEvent(new Event(publicationEvent))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="dos-history" aria-label="Release history">
      <h2>Release history</h2>
      <p className="dos-muted">
        Every Save to Preview is kept. Make an earlier version the Preview to check it again, or
        restore Live to it if something went wrong. Your current edits aren&rsquo;t affected.
      </p>
      <ol>
        {history.releases.map((release) => (
          <li key={release.id} aria-label={`Version ${release.id}`}>
            <div className="dos-history-version">
              <strong>v{release.id}</strong>
              {release.live && <span className="dos-history-mark is-live">Live</span>}
              {release.preview && <span className="dos-history-mark">Preview</span>}
            </div>
            <div className="dos-history-meta">
              Saved {when(release.at)} by {release.by}
              {release.designosVersion && (
                <span className="dos-muted"> · Design OS {release.designosVersion}</span>
              )}
            </div>
            {history.canPublish && (
              <div className="dos-history-actions">
                {!release.preview && (
                  <button
                    type="button"
                    className="dos-button"
                    disabled={busy}
                    onClick={() => void run('use-as-preview', release.id)}
                  >
                    Make this the Preview
                  </button>
                )}
                {!release.live && (
                  <button
                    type="button"
                    className="dos-button"
                    disabled={busy}
                    onClick={() => setConfirm(release.id)}
                  >
                    Restore Live to v{release.id}
                  </button>
                )}
              </div>
            )}
            {confirm === release.id && (
              <div className="dos-publish-confirm" role="alertdialog" aria-label="Restore Live">
                <p>
                  Replace the live site with version {release.id}, saved {when(release.at)}?
                  Visitors see it at once.{' '}
                  {history.live
                    ? `Version ${history.live} stays here, so you can go back to it.`
                    : ''}
                </p>
                <button
                  type="button"
                  className="dos-button dos-button--primary"
                  disabled={busy}
                  onClick={() => void run('restore', release.id)}
                >
                  Restore Live
                </button>
                <button type="button" className="dos-button" onClick={() => setConfirm(null)}>
                  Cancel
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {history.hasNextPage && (
        <button type="button" className="dos-button" onClick={() => void load(history.page + 1)}>
          Show older versions
        </button>
      )}
      <p role="status">{message}</p>
    </section>
  )
}
