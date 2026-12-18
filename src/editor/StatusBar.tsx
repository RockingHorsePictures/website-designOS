'use client'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { Modal } from './Modal'
import { publicationEvent } from './publication-event'
import { editorMark } from '../components/site/EditBar'

// On every admin screen: the one path Edits → Preview → Live, where the site stands on it, the
// actions that move it along, and "What changed" (src/lib/site-state.ts).
type Field = { field: string; label?: string; before?: string; after?: string }
type Change = {
  area: 'collection' | 'global'
  slug: string
  id?: string
  title: string
  type?: string
  kind: 'added' | 'changed' | 'removed'
  fields: Field[]
  locales: string[]
  href: string | null
}
type Release = { id: number; at: string | null; by: string | null }
// A record Save to Preview couldn't release (src/lib/releases.ts).
type Problem = { collection: string; id: string; title: string; messages: string[]; href: string }
const problemSummary = (problems: Problem[]) =>
  problems.length === 1
    ? 'Fix this before Save to Preview:'
    : `Fix these ${problems.length} before Save to Preview:`
type State = {
  codePreview?: boolean
  state: 'edits' | 'preview' | 'live' | 'empty'
  edits: Change[]
  unreleased: Change[]
  preview: Release | null
  live: Release | null
  canPublish: boolean
  defaultLocale: string
  // Whole-site scheduled publishing (src/lib/scheduled-publish.ts).
  scheduled: { release: number; at: string; by: string } | null
  failed: { release: number; at: string; reason: string } | null
}
const when = (at: string) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
// The datetime-local value for tomorrow at 09:00 on this computer's clock.
function tomorrowMorning() {
  const date = new Date(Date.now() + 86_400_000)
  date.setHours(9, 0, 0, 0)
  return local(date)
}
const local = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

// Contributors and reviewers see the buttons, disabled (src/lib/roles.ts).
const publishersOnly = 'Editors and administrators save to Preview and publish.'
export function ago(at: string | null, now = Date.now()) {
  if (!at) return ''
  const minutes = Math.max(0, Math.round((now - new Date(at).getTime()) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
// "Saved 2 h ago by ana@example.com." for a release, or '' without one.
const who = (what: string, release: Release | null) =>
  release
    ? `${what.replace('{id}', String(release.id))} ${ago(release.at)}${release.by ? ` by ${release.by}` : ''}.`
    : ''

export function StatusBar() {
  const pathname = usePathname()
  const [state, setState] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [details, setDetails] = useState(false)
  const [problems, setProblems] = useState<Problem[]>([])
  const [later, setLater] = useState(tomorrowMorning)
  // The time the state was read, for "overdue" and the earliest time to schedule.
  const [now, setNow] = useState(() => Date.now())
  const refresh = useCallback(async () => {
    const response = await fetch('/api/publication/changes').catch(() => null)
    if (response?.ok) {
      setState(await response.json())
      setNow(Date.now())
    }
  }, [])
  // Again on every screen change, when the window regains focus, and every 30 seconds.
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/publication/changes', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (!value) return
        setState(value)
        setNow(Date.now())
        // Lets the public site offer this person an edit bar (src/components/site/EditBar.tsx).
        try {
          localStorage.setItem(editorMark, '1')
        } catch {}
      })
      .catch(() => {})
    return () => controller.abort()
  }, [pathname])
  useEffect(() => {
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    window.addEventListener(publicationEvent, onFocus)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 30_000)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(publicationEvent, onFocus)
      window.clearInterval(timer)
    }
  }, [refresh])
  if (!state || state.codePreview || pathname?.startsWith('/admin/login')) return null

  async function run(action: 'preview' | 'publish' | 'schedule' | 'cancel-schedule') {
    setBusy(true)
    setMessage('')
    try {
      const at = action === 'schedule' ? new Date(later).toISOString() : undefined
      const response = await fetch('/api/publication', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, expected: state?.preview?.id ?? null, at }),
      })
      const body = await response.json()
      setProblems(Array.isArray(body.problems) ? body.problems : [])
      if (!response.ok)
        throw new Error(body.problems?.length ? problemSummary(body.problems) : body.error)
      setConfirm(false)
      setMessage(
        action === 'preview'
          ? 'Saved to Preview.'
          : action === 'publish'
            ? 'Published to Live.'
            : action === 'schedule'
              ? `Preview v${state?.preview?.id} will go live ${when(at!)}.`
              : 'Scheduled publish cancelled.',
      )
      window.dispatchEvent(new Event(publicationEvent))
      await refresh()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const edits = state.edits.length
  const unreleased = state.unreleased.length
  // Preview can go Live whenever it differs from Live, whatever edits wait in the workspace.
  const publishable = Boolean(state.preview && (unreleased > 0 || !state.live))
  // Due more than 5 minutes ago and still waiting: nothing is running the site's scheduled jobs.
  const overdue = Boolean(
    state.scheduled && new Date(state.scheduled.at).getTime() < now - 5 * 60_000,
  )
  return (
    <section className="dos-statusbar" aria-label="Site status" data-state={state.state}>
      <ol className="dos-statusbar-path">
        <li className={edits ? 'is-pending' : 'is-done'}>
          {edits
            ? count(edits, 'edit not in Preview', 'edits not in Preview')
            : 'All edits in Preview'}
        </li>
        <li
          className={state.preview ? (unreleased ? 'is-pending' : 'is-done') : 'is-empty'}
          title={who('Saved', state.preview)}
        >
          {state.preview
            ? `Preview v${state.preview.id} (${ago(state.preview.at)})`
            : 'No Preview yet'}
        </li>
        <li className={state.live ? 'is-done' : 'is-empty'} title={who('Published', state.live)}>
          {state.live ? `Live v${state.live.id} (${ago(state.live.at)})` : 'Not live yet'}
        </li>
        {state.scheduled && (
          <li
            className={overdue ? 'is-late' : 'is-scheduled'}
            title={`Scheduled by ${state.scheduled.by}`}
          >
            v{state.scheduled.release} {overdue ? 'was due' : 'goes live'}{' '}
            {when(state.scheduled.at)}
          </li>
        )}
      </ol>
      <div className="dos-statusbar-actions">
        {(edits > 0 || unreleased > 0) && (
          <button type="button" className="dos-statusbar-link" onClick={() => setDetails(true)}>
            What changed
          </button>
        )}
        <button
          type="button"
          className="dos-button"
          disabled={busy || !state.canPublish || !edits}
          title={state.canPublish ? undefined : publishersOnly}
          onClick={() => void run('preview')}
        >
          Save to Preview
        </button>
        {state.preview && (
          <a className="dos-button" href="/preview" target="_blank" rel="noreferrer">
            View Preview ↗
          </a>
        )}
        <button
          type="button"
          className="dos-button dos-button--primary"
          disabled={busy || !state.canPublish || !publishable}
          title={state.canPublish ? undefined : publishersOnly}
          onClick={() => setConfirm(true)}
        >
          Publish to Live
        </button>
        {state.live && (
          <a className="dos-button" href="/" target="_blank" rel="noreferrer">
            View Live ↗
          </a>
        )}
        {state.scheduled && state.canPublish && (
          <button
            type="button"
            className="dos-statusbar-link"
            disabled={busy}
            onClick={() => void run('cancel-schedule')}
          >
            Cancel scheduled publish
          </button>
        )}
      </div>
      {confirm && (
        <div className="dos-statusbar-confirm" role="alertdialog" aria-label="Publish to Live">
          <p>
            Publish Preview v{state.preview?.id} as the whole live site?{' '}
            {count(unreleased, 'change', 'changes')} will go live. Edits not in Preview stay in your
            workspace.
            {state.scheduled ? ' Publishing now cancels the scheduled publish.' : ''}
          </p>
          <button
            type="button"
            className="dos-button dos-button--primary"
            disabled={busy}
            onClick={() => void run('publish')}
          >
            Publish now
          </button>
          <span className="dos-statusbar-later">
            <label>
              or at{' '}
              <input
                type="datetime-local"
                value={later}
                min={local(new Date(now + 2 * 60_000))}
                onChange={(event) => setLater(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="dos-button"
              disabled={busy || !later}
              onClick={() => void run('schedule')}
            >
              Publish later
            </button>
          </span>
          <button type="button" className="dos-button" onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      )}
      {overdue && (
        <p className="dos-statusbar-problems" role="note">
          The scheduled publish hasn&rsquo;t run. The site&rsquo;s scheduler may not be set up: ask
          whoever hosts it (docs/OPERATIONS.md, &ldquo;Scheduled publishing&rdquo;), or publish now.
        </p>
      )}
      {state.failed && !state.scheduled && (
        <p className="dos-statusbar-problems" role="note">
          The scheduled publish of v{state.failed.release} didn&rsquo;t happen:{' '}
          {state.failed.reason}
        </p>
      )}
      {message && (
        <p className="dos-statusbar-message" role="status">
          {message}
        </p>
      )}
      {problems.length > 0 && (
        <ul className="dos-statusbar-problems" aria-label="Fix before Save to Preview">
          {problems.map((problem) => (
            <li key={`${problem.collection}:${problem.id}`}>
              <a href={problem.href}>{problem.title}</a>: {problem.messages.join(' ')}
            </li>
          ))}
        </ul>
      )}
      {details && (
        <Modal title="What changed" wide onClose={() => setDetails(false)}>
          <Changes
            heading="Edits not in Preview"
            changes={state.edits}
            main={state.defaultLocale}
          />
          <Changes
            heading="In Preview, not on Live"
            changes={state.unreleased}
            main={state.defaultLocale}
            note={[
              who('Preview v{id} was saved', state.preview),
              who('Live v{id} was published', state.live),
            ]
              .filter(Boolean)
              .join(' ')}
          />
        </Modal>
      )}
    </section>
  )
}

function Changes({
  heading,
  changes,
  main,
  note,
}: {
  heading: string
  changes: Change[]
  main: string
  note?: string
}) {
  return (
    <section className="dos-changes" aria-label={heading}>
      <h3>
        {heading} ({changes.length})
      </h3>
      {note && <p className="dos-muted">{note}</p>}
      {!changes.length && <p className="dos-muted">Nothing.</p>}
      <ul>
        {changes.map((change) => (
          <li key={`${change.area}:${change.slug}:${change.id ?? ''}`}>
            <span className={`dos-change-kind dos-change-kind--${change.kind}`}>
              {change.kind === 'added' ? 'New' : change.kind === 'removed' ? 'Removed' : 'Changed'}
            </span>{' '}
            {change.href ? <a href={change.href}>{change.title}</a> : <span>{change.title}</span>}{' '}
            <span className="dos-muted">
              {change.type ?? change.slug}
              {change.locales.length > 1 || change.locales[0] !== main
                ? ` · ${change.locales.join(', ')}`
                : ''}
            </span>
            {change.fields.length > 0 && (
              <ul className="dos-change-fields">
                {change.fields.map((field) => (
                  <li key={field.field}>
                    <strong>{field.label ?? field.field}</strong>
                    {field.before !== undefined || field.after !== undefined ? (
                      <>
                        : <del>{field.before || '(empty)'}</del> →{' '}
                        <ins>{field.after || '(empty)'}</ins>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
