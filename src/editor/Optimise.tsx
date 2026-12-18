'use client'
import { useCallback, useEffect, useState } from 'react'
import type { OptimiseRun } from '../lib/ai/optimise-run'
import { optimiseKinds, optimiseLabels, type OptimiseKind } from '../lib/optimise-labels'

// Overview → Optimise (src/lib/ai/optimise-run.ts): the site's AI makes safe fixes as drafts in
// one named batch, which a person reviews in Changes by AI, then saves a Preview and publishes.
// The page asks for one fix at a time and shows each as it lands.
type Overview = {
  enabled: boolean
  plan: Record<OptimiseKind, number>
  total: number
  batchFixes: number
  run: OptimiseRun | null
}
const count = (n: number, kind: OptimiseKind) =>
  `${n.toLocaleString()} ${n === 1 ? optimiseLabels[kind].one : optimiseLabels[kind].many}`
const pauses: Record<NonNullable<OptimiseRun['paused']>, string> = {
  limit: 'Today’s AI requests have all been used. Continue tomorrow, or stop here.',
  budget: 'The AI budget for today or this month has been used. Continue once it resets.',
  off: 'AI is off on this site, so the run is paused.',
  error: 'The AI service didn’t answer. Continue to try again.',
}
const statuses = { fixed: 'Fixed', skipped: 'Skipped', failed: 'Not changed' }

async function post(body: Record<string, unknown>) {
  const response = await fetch('/api/optimise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const value = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(value.error || 'Optimise didn’t work. Try again.')
  return value as { run: OptimiseRun; busy?: boolean }
}

export function Optimise() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const response = await fetch('/api/optimise', { cache: 'no-store' })
    if (response.status === 401 || response.status === 403) return null
    const value = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(value.error || 'Optimise could not be loaded.')
    return value as Overview
  }, [])
  useEffect(() => {
    let cancelled = false
    load()
      .then((value) => {
        if (cancelled) return
        if (value) setOverview(value)
        else setHidden(true)
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [load])

  const run = overview?.run ?? null
  const setRun = (next: OptimiseRun) => setOverview((o) => (o ? { ...o, run: next } : o))

  // While a run is under way, ask for the next fix until it is done, paused or stopped.
  const runId = run?.id
  const running = run?.status === 'running'
  useEffect(() => {
    if (!runId || !running) return
    const id = runId
    let cancelled = false
    const next = async () => {
      while (!cancelled) {
        let result: { run: OptimiseRun; busy?: boolean }
        try {
          result = await post({ action: 'step', id })
        } catch (e) {
          setError((e as Error).message)
          break
        }
        if (cancelled) break
        setRun(result.run)
        if (result.busy) await new Promise((r) => setTimeout(r, 3000))
        else if (result.run.status !== 'running') break
      }
      // The plan changes as fixes land.
      if (!cancelled) load().then((value) => value && !cancelled && setOverview(value))
    }
    void next()
    return () => {
      cancelled = true
    }
  }, [runId, running, load])

  const act = async (body: Record<string, unknown>) => {
    setBusy(true)
    setError('')
    try {
      setRun((await post(body)).run)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (hidden) return null
  const active = run && (run.status === 'running' || run.status === 'paused')
  return (
    <section className="dos-panel dos-measure dos-optimise" aria-labelledby="optimise-title">
      <h2 id="optimise-title">Optimise</h2>
      <p>
        The site&rsquo;s AI makes safe fixes as drafts, in one batch. You review them in Changes by
        AI, keep or undo each, then save a Preview and publish. It never publishes, and it writes
        facts only from Approved Facts.
      </p>
      {error && <p role="alert">{error}</p>}
      {!overview && !error && <p aria-live="polite">Checking what can be fixed…</p>}
      {overview && !overview.enabled && (
        <p className="dos-optimise__note">
          Optimise needs the site&rsquo;s AI, which is off. A developer can turn it on in hosting
          (docs/OPERATIONS.md → AI).
        </p>
      )}
      {overview && overview.enabled && !active && (
        <>
          {overview.total ? (
            <div className="dos-optimise__block">
              <h3>Ready to fix</h3>
              <ul className="dos-optimise__plan">
                {optimiseKinds
                  .filter((kind) => overview.plan[kind] > 0)
                  .map((kind) => (
                    <li key={kind}>{count(overview.plan[kind], kind)}</li>
                  ))}
              </ul>
              <div className="dos-optimise__actions">
                <button
                  type="button"
                  className="dos-button dos-button--primary"
                  disabled={busy}
                  onClick={() => act({ action: 'start', scope: 'batch' })}
                >
                  Fix up to {overview.batchFixes}
                </button>
                {overview.total > overview.batchFixes && (
                  <button
                    type="button"
                    className="dos-button"
                    disabled={busy}
                    onClick={() => act({ action: 'start', scope: 'all' })}
                  >
                    Fix everything ({overview.total.toLocaleString()})
                  </button>
                )}
              </div>
              <p className="dos-optimise__note">
                Each fix is one AI request, within the site&rsquo;s daily and monthly AI caps.
                Optimise pauses when they are reached, and you can stop it at any time.
              </p>
            </div>
          ) : (
            <p>Nothing to fix right now.</p>
          )}
        </>
      )}
      {run && <RunView run={run} busy={busy} act={act} />}
    </section>
  )
}

function RunView({
  run,
  busy,
  act,
}: {
  run: OptimiseRun
  busy: boolean
  act: (body: Record<string, unknown>) => void
}) {
  const active = run.status === 'running' || run.status === 'paused'
  const review = `/admin/ai-changes?batch=${encodeURIComponent(run.id)}`
  const tally = `${run.fixed} fixed${run.counts.skipped ? ` · ${run.counts.skipped} skipped` : ''}${
    run.counts.failed ? ` · ${run.counts.failed} not changed` : ''
  }`
  return (
    <div className="dos-optimise__block">
      <h3>{active ? 'Under way' : run.status === 'done' ? 'Last run' : 'Stopped'}</h3>
      <p>
        <strong>{run.name}</strong>, started by {run.startedBy}.
      </p>
      {active && (
        <>
          <progress
            className="dos-optimise__progress"
            max={run.total}
            value={run.position}
            aria-label={`Worked through ${run.position} of ${run.total}`}
          />
          <p role="status">
            {tally}
            {run.status === 'running' && run.next
              ? `. Now: ${optimiseLabels[run.next.kind].one} for “${run.next.title}”…`
              : '.'}
          </p>
          {run.status === 'paused' && run.paused && (
            <p className="dos-optimise__note">{pauses[run.paused]}</p>
          )}
          <div className="dos-optimise__actions">
            {run.status === 'paused' && (
              <button
                type="button"
                className="dos-button dos-button--primary"
                disabled={busy}
                onClick={() => act({ action: 'resume', id: run.id })}
              >
                Continue
              </button>
            )}
            <button
              type="button"
              className="dos-button"
              disabled={busy}
              onClick={() => act({ action: 'stop', id: run.id })}
            >
              Stop
            </button>
          </div>
        </>
      )}
      {!active && (
        <p role="status">
          {run.fixed
            ? `${tally}. Review them in Changes by AI: keep or undo each, then save a Preview and publish.`
            : `${tally}. Nothing was changed.`}
        </p>
      )}
      {run.fixed > 0 && (
        <p className="dos-optimise__review">
          <a href={review}>Review “{run.name}” in Changes by AI</a>
        </p>
      )}
      {run.done.length > 0 && (
        <details>
          <summary>Latest fixes ({run.done.length})</summary>
          <ul className="dos-optimise__done">
            {run.done.map((item, i) => (
              <li key={`${item.title}-${i}`}>
                <span className={`dos-optimise__status dos-optimise__status--${item.status}`}>
                  {statuses[item.status]}
                </span>{' '}
                {optimiseLabels[item.kind].one} for “{item.title}”
                {item.note ? <small>{item.note}</small> : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
