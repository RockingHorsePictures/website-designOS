'use client'
import { useCallback, useEffect, useState } from 'react'
import type { HealthRun, StoredAlert } from '../lib/health-runs'
import { alertKinds, type AlertKind } from '../lib/health-alerts'
import { nearestPoint, scoreChange, trendPath, trendPoints } from '../lib/health-trend'

type Summary = Omit<HealthRun, 'alerts'> & { alertCount: number }
type History = {
  latest: HealthRun | null
  runs: Summary[]
  scheduler: boolean
  canRun: boolean
  canRedirect: boolean
}
const groupHeadings: Record<AlertKind, string> = {
  'fact-review': 'Facts due for review',
  'broken-link': 'Broken links',
  'missing-alt': 'Image descriptions',
  'thin-page': 'Thin pages',
  unanswered: 'Questions no page answers',
}
const day = (at: string) =>
  new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const moment = (at: string) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// The daily Site health check on Overview (src/lib/health-runs.ts): the score and its trend over
// recent checks, what the crawl of Live found, and the latest alerts with where to fix each.
export function HealthHistory() {
  const [history, setHistory] = useState<History | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const res = await fetch('/api/site-health/history', { credentials: 'include' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.error || 'Site health history is unavailable.')
    setHistory(body as History)
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch resolves.
    load().catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [load])

  async function runNow() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/site-health/runs', { method: 'POST', credentials: 'include' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'The check failed.')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The check failed.')
    } finally {
      setBusy(false)
    }
  }

  if (!history) return error ? <p role="alert">{error}</p> : null
  const latest = history.latest
  // Oldest first, for the trend.
  const runs = [...history.runs].reverse()
  return (
    <div className="dos-health-history">
      <div className="dos-panel-head">
        <div>
          <h3>Daily check</h3>
          {latest ? (
            <p>
              Last checked {moment(latest.at)}
              {latest.trigger === 'manual' ? ' (run by hand)' : ''}. {crawlText(latest.crawl)}
            </p>
          ) : (
            <p>
              {history.scheduler
                ? 'No checks yet. The site is checked every day at 05:00 UTC.'
                : 'No checks yet. The site is checked every day once the scheduler is set up (see “Scheduled publishing” in the operations guide).'}
            </p>
          )}
        </div>
        {history.canRun && (
          <button type="button" className="dos-button" disabled={busy} onClick={runNow}>
            {busy ? 'Checking…' : 'Run the daily check now'}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {latest && <ScoreTile runs={runs} />}
      {latest && (
        <Alerts key={latest.id} alerts={latest.alerts} canRedirect={history.canRedirect} />
      )}
      {runs.length > 0 && (
        <details className="dos-health-runs">
          <summary>Recent checks ({runs.length})</summary>
          <div className="dos-table-scroll" role="region" aria-label="Recent checks" tabIndex={0}>
            <table>
              <caption className="dos-visually-hidden">Recent Site health checks</caption>
              <thead>
                <tr>
                  <th scope="col">Checked</th>
                  <th scope="col">Score</th>
                  <th scope="col">Must fix</th>
                  <th scope="col">Should fix</th>
                  <th scope="col">Suggestions</th>
                  <th scope="col">Alerts</th>
                  <th scope="col">Live</th>
                </tr>
              </thead>
              <tbody>
                {history.runs.map((run) => (
                  <tr key={run.id}>
                    <th scope="row">{moment(run.at)}</th>
                    <td>{run.score}</td>
                    <td>{run.counts.blocker}</td>
                    <td>{run.counts.warning}</td>
                    <td>{run.counts.recommendation}</td>
                    <td>
                      {run.alertCount}
                      {run.newAlerts ? ` (${run.newAlerts} new)` : ''}
                    </td>
                    <td>
                      {run.crawl && 'pages' in run.crawl
                        ? `${run.crawl.pages} pages, ${run.crawl.broken} broken links`
                        : 'Not crawled'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  )
}

function crawlText(crawl: HealthRun['crawl']) {
  if (!crawl) return ''
  if ('skipped' in crawl) return `Live wasn’t crawled: ${crawl.skipped}`
  return `Live: ${crawl.pages} pages crawled${crawl.stopped === 'done' ? '' : ' (stopped early)'}, ${crawl.broken === 1 ? '1 broken link' : `${crawl.broken} broken links`}.`
}

const width = 240
const height = 48

function ScoreTile({ runs }: { runs: Summary[] }) {
  const recent = runs.slice(-60)
  const scores = recent.map((r) => r.score)
  const points = trendPoints(scores, width, height)
  const [active, setActive] = useState<number | null>(null)
  const change = scoreChange(scores)
  const last = points[points.length - 1]
  const shown = active ?? points.length - 1
  return (
    <div className="dos-health-tile">
      <div>
        <p className="dos-health-tile__label">Site health score</p>
        <p className="dos-health-tile__value">
          {scores[scores.length - 1]}
          <span>/100</span>
        </p>
        {change && (
          <p
            className={`dos-health-tile__delta dos-health-tile__delta--${change.change > 0 ? 'up' : change.change < 0 ? 'down' : 'same'}`}
          >
            <span aria-hidden="true">
              {change.change > 0 ? '▲' : change.change < 0 ? '▼' : '■'}
            </span>{' '}
            {change.text}
          </p>
        )}
      </div>
      {points.length > 1 && (
        <figure className="dos-health-trend">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            width={width}
            height={height}
            role="img"
            tabIndex={0}
            aria-label={`Score over the last ${points.length} checks, from ${scores[0]} to ${scores[scores.length - 1]}. Use the arrow keys to read each check.`}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              setActive(nearestPoint(points, ((e.clientX - box.left) / box.width) * width))
            }}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              const from = active ?? points.length - 1
              setActive(
                Math.max(0, Math.min(points.length - 1, from + (e.key === 'ArrowLeft' ? -1 : 1))),
              )
            }}
          >
            <line
              className="dos-health-trend__base"
              x1="0"
              x2={width}
              y1={height - 4}
              y2={height - 4}
            />
            <path className="dos-health-trend__line" d={trendPath(points)} />
            {active !== null && (
              <line
                className="dos-health-trend__hair"
                x1={points[active].x}
                x2={points[active].x}
                y1="0"
                y2={height}
              />
            )}
            <circle
              className="dos-health-trend__dot"
              cx={(active !== null ? points[active] : last).x}
              cy={(active !== null ? points[active] : last).y}
              r="4"
            />
          </svg>
          <figcaption aria-live="polite">
            {day(recent[shown].at)}: {recent[shown].score}
          </figcaption>
        </figure>
      )}
    </div>
  )
}

function Alerts({ alerts, canRedirect }: { alerts: StoredAlert[]; canRedirect: boolean }) {
  const [added, setAdded] = useState<Record<string, string>>({})
  if (!alerts.length) return <p>No alerts from the latest check.</p>
  async function addRedirect(alert: StoredAlert) {
    if (!alert.redirect) return
    const res = await fetch('/api/redirects', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...alert.redirect, reason: 'Suggested by Site health' }),
    })
    const body = await res.json().catch(() => ({}))
    setAdded((now) => ({
      ...now,
      [alert.key]: res.ok
        ? 'Redirect added. It reaches visitors with the next Preview and Live.'
        : body.errors?.[0]?.message || 'The redirect could not be added.',
    }))
  }
  return (
    <div className="dos-health-alerts">
      <h3>Alerts ({alerts.length})</h3>
      {alertKinds.map((kind) => {
        const items = alerts.filter((a) => a.kind === kind)
        if (!items.length) return null
        const fresh = items.filter((a) => a.new).length
        return (
          <details key={kind} open={kind !== 'thin-page'}>
            <summary>
              {groupHeadings[kind]} ({items.length}
              {fresh ? `, ${fresh} new` : ''})
            </summary>
            <ul>
              {items.map((alert) => (
                <li key={alert.key}>
                  <strong>
                    <a href={alert.href}>{alert.title}</a>
                  </strong>
                  {alert.new && <span className="dos-badge">New</span>}
                  {alert.detail && <> — {alert.detail}</>}
                  {alert.redirect && canRedirect && !added[alert.key] && (
                    <>
                      {' '}
                      <button
                        type="button"
                        className="dos-button dos-button--small"
                        onClick={() => addRedirect(alert)}
                      >
                        Redirect to {alert.redirect.to}
                      </button>
                    </>
                  )}
                  {added[alert.key] && <span role="status"> {added[alert.key]}</span>}
                </li>
              ))}
            </ul>
          </details>
        )
      })}
      <p className="dos-health-alerts__note">
        New alerts also appear in the bell for editors and administrators. Each alert clears at the
        next check once it’s fixed.
      </p>
    </div>
  )
}
