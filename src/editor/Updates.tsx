'use client'
import { useEffect, useState, type FormEvent } from 'react'
import type { UpdatesState } from '../lib/site-updates'
import { Modal } from './Modal'

// Overview → Design OS updates, for administrators (src/lib/site-updates.ts). A release is
// prepared and tested on its own code preview by the site's updates workflow; Install starts the
// workflow's install job, which checks it again and merges it.
async function post(body: object): Promise<UpdatesState> {
  const res = await fetch('/api/updates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(result.error || 'That did not work. Try again.')
  return result
}
const fetchState = (signal?: AbortSignal): Promise<UpdatesState | null> =>
  fetch('/api/updates', { signal })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null)
// Versions read as people write them: 1.2.0, not the tag v1.2.0.
const plain = (tag: string) => tag.replace(/^v/, '')
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' })
const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const newer = (a: string, b: string) => {
  const pa = a.split(/[.-]/).map(Number)
  const pb = b.split(/[.-]/).map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
  return false
}
const expiresSoon = (iso: string | null) =>
  Boolean(iso) && new Date(iso!).getTime() - Date.now() < 30 * 86400_000

export function Updates() {
  const [state, setState] = useState<UpdatesState | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [key, setKey] = useState('')
  const [showKeyForm, setShowKeyForm] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void fetchState(controller.signal).then((value) => value && setState(value))
    return () => controller.abort()
  }, [])
  // Follows progress while GitHub is preparing, testing or installing.
  const waiting = Boolean(
    state &&
    (state.installing ||
      state.pull?.state === 'testing' ||
      state.run?.status === 'queued' ||
      state.run?.status === 'in_progress'),
  )
  useEffect(() => {
    if (!waiting) return
    const id = window.setInterval(
      () => void fetchState().then((value) => value && setState(value)),
      20_000,
    )
    return () => window.clearInterval(id)
  }, [waiting])
  if (!state) return null

  async function run(body: object, done: string) {
    setBusy(true)
    setMessage('')
    try {
      setState(await post(body))
      setMessage(done)
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not work. Try again.')
      return false
    } finally {
      setBusy(false)
    }
  }
  async function saveKey(event: FormEvent) {
    event.preventDefault()
    if (await run({ action: 'save-key', key }, 'Saved. Updates can now be installed from here.')) {
      setKey('')
      setShowKeyForm(false)
    }
  }
  const available = state.latest && newer(state.latest.version, state.current) ? state.latest : null
  const tag = plain(state.pull?.tag || available?.version || '')
  const notes = state.latest?.url ? (
    <a className="dos-button" href={state.latest.url} target="_blank" rel="noreferrer">
      What&apos;s new
    </a>
  ) : null
  const keyForm = (
    <form className="dos-update-key" onSubmit={(event) => void saveKey(event)}>
      <ol>
        <li>
          <a href={state.keyLink || '#'} target="_blank" rel="noreferrer">
            Open GitHub&apos;s form for an update key
          </a>
          . It&apos;s filled in for you: under <strong>Repository access</strong> choose{' '}
          <strong>Only select repositories</strong> and pick <code>{state.repository}</code>, then
          choose <strong>Generate token</strong> and copy it.
        </li>
        <li>
          <div className="dos-update-key-row">
            <label>
              Paste the key here{' '}
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder="github_pat_…"
                required
              />
            </label>
            <button className="dos-button dos-button--primary" disabled={busy || !key.trim()}>
              Save key
            </button>
          </div>
        </li>
      </ol>
      <small>
        The key is stored encrypted and is only used to start updates and read their progress. It
        can&apos;t change your site&apos;s code.
      </small>
    </form>
  )

  let body: React.ReactNode = null
  let actions: React.ReactNode = null
  if (state.key.problem) {
    body = (
      <>
        <strong>Updates can&apos;t be installed from here right now.</strong> {state.key.problem}
        {keyForm}
      </>
    )
  } else if (state.installing) {
    const failed =
      state.run &&
      state.run.conclusion &&
      state.run.conclusion !== 'success' &&
      new Date(state.run.at) >= new Date(state.installing.at)
    body = failed ? (
      <>
        <strong>Design OS {plain(state.installing.tag)} wasn&apos;t installed.</strong> GitHub
        stopped before changing anything. Your site is unchanged.
      </>
    ) : (
      <>
        <strong>Installing Design OS {plain(state.installing.tag)}…</strong> Started by{' '}
        {state.installing.by || 'an administrator'} at {time(state.installing.at)}. Your site stays
        online: its database is backed up, then the live site is rebuilt with the update. This
        usually takes a few minutes.
      </>
    )
    actions = failed && state.run && (
      <a className="dos-button" href={state.run.url} target="_blank" rel="noreferrer">
        See why
      </a>
    )
  } else if (state.installed) {
    body = (
      <>
        <strong>Design OS {plain(state.installed.tag)} is installed.</strong>{' '}
        {state.installed.by ? `${state.installed.by} installed it` : 'Installed'} on{' '}
        {day(state.installed.at)}.
      </>
    )
    actions = notes
  } else if (state.workflow === 'old' && state.replaceWorkflow && (available || state.pull)) {
    const replace = state.replaceWorkflow
    body = (
      <>
        <strong>One step before updates install from here.</strong> Your site&apos;s updates
        workflow is an older copy. Copy the new one, open the file in GitHub, select everything in
        it, paste, and choose <strong>Commit changes</strong>.
      </>
    )
    actions = (
      <>
        <button
          className="dos-button"
          onClick={() =>
            void navigator.clipboard
              ?.writeText(replace.text)
              .then(() => setMessage('Copied. Now open it in GitHub and paste over everything.'))
              .catch(() => setMessage("Your browser didn't allow copying. Try again."))
          }
        >
          Copy the new workflow
        </button>
        <a className="dos-button" href={replace.editURL} target="_blank" rel="noreferrer">
          Open it in GitHub
        </a>
      </>
    )
  } else if (!state.workflow) {
    if (available)
      body = (
        <>
          <strong>Design OS {available.version} is available.</strong> To install it from here,
          first turn on automatic updates in the checklist below.
        </>
      )
  } else if (!state.key.saved) {
    if (available || state.pull)
      body = (
        <>
          <strong>Design OS {plain(state.pull?.tag || available!.version)} is available.</strong>{' '}
          Set up one-click updates once, and install this and later updates from here.
          {keyForm}
        </>
      )
  } else if (state.pull?.state === 'ready') {
    body = (
      <>
        <strong>Design OS {plain(state.pull.tag)} is ready to install.</strong> It passed its tests
        on a preview copy of your site.
        {state.pull.workflowChanges &&
          ' It also changes a GitHub workflow, which its pull request shows how to update by hand.'}
      </>
    )
    actions = (
      <>
        {notes}
        {state.pull.previewURL && (
          <a className="dos-button" href={state.pull.previewURL} target="_blank" rel="noreferrer">
            See the preview
          </a>
        )}
        <button
          className="dos-button dos-button--primary"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          Install update
        </button>
      </>
    )
  } else if (state.pull?.state === 'testing') {
    body = (
      <>
        <strong>Testing Design OS {plain(state.pull.tag)}…</strong> {state.pull.reasons.join(' ')}{' '}
        This page updates when it&apos;s ready.
      </>
    )
    actions = notes
  } else if (state.pull?.state === 'attention') {
    body = (
      <>
        <strong>
          Design OS {plain(state.pull.tag)} needs attention before it can be installed.
        </strong>
        <ul>
          {state.pull.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </>
    )
    actions = (
      <>
        <a className="dos-button" href={state.pull.url} target="_blank" rel="noreferrer">
          Open the update
        </a>
        <button
          className="dos-button"
          disabled={busy}
          onClick={() => void run({ action: 'check' }, 'Checking for updates again.')}
        >
          Check again
        </button>
      </>
    )
  } else if (available) {
    const preparing = state.run?.status === 'queued' || state.run?.status === 'in_progress'
    body = preparing ? (
      <>
        <strong>Preparing Design OS {available.version}…</strong> GitHub is copying it onto your
        site and starting its tests.
      </>
    ) : (
      <>
        <strong>Design OS {available.version} is available.</strong> It&apos;s prepared and tested
        on a preview copy of your site before you install it. GitHub checks every day, or check now.
      </>
    )
    actions = (
      <>
        {notes}
        {!preparing && (
          <button
            className="dos-button"
            disabled={busy}
            onClick={() => void run({ action: 'check' }, 'GitHub is preparing the update.')}
          >
            Check now
          </button>
        )}
      </>
    )
  } else if (state.key.saved && expiresSoon(state.key.expiresAt)) {
    body = (
      <>
        <strong>Your update key stops working on {day(state.key.expiresAt!)}.</strong> Make a new
        one and paste it here so updates keep installing.
        {showKeyForm && keyForm}
      </>
    )
    actions = !showKeyForm && (
      <button className="dos-button" onClick={() => setShowKeyForm(true)}>
        Replace key
      </button>
    )
  }
  if (!body) return null
  return (
    <aside className="dos-update dos-updates" aria-label="Design OS updates">
      <span className="dos-update-dot" aria-hidden="true" />
      <div className="dos-updates-body">
        <div className="dos-updates-text">{body}</div>
        {message && (
          <p className="dos-updates-message" role="status">
            {message}
          </p>
        )}
      </div>
      {actions && <div className="dos-updates-actions">{actions}</div>}
      {confirming && state.pull && (
        <Modal title={`Install Design OS ${tag}?`} onClose={() => setConfirming(false)}>
          <div className="dos-form">
            <p>
              Your live site is rebuilt with the update. Its database is backed up first, then
              updated. The site stays online, and this usually takes a few minutes.
            </p>
            <div className="dos-button-row">
              <button className="dos-button" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button
                className="dos-button dos-button--primary"
                disabled={busy}
                onClick={() => void run({ action: 'install' }, '').then(() => setConfirming(false))}
              >
                Install now
              </button>
            </div>
          </div>
        </Modal>
      )}
    </aside>
  )
}
