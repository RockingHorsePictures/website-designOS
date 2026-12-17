'use client'
import { useEffect, useState } from 'react'
import type { MeasureSummary } from '../lib/measure-store'
import { assistantLabels, formatVital, type Rating, type VitalName } from '../lib/measure'

type Summary = MeasureSummary & { on: boolean }
const vitalLabels: Partial<Record<VitalName, { name: string; about: string }>> = {
  LCP: { name: 'Loading', about: 'Largest Contentful Paint: when the main content has appeared.' },
  INP: { name: 'Responsiveness', about: 'Interaction to Next Paint: how quickly the page reacts.' },
  CLS: { name: 'Visual stability', about: 'Cumulative Layout Shift: how much the page jumps.' },
}
const ratingText: Record<Rating, { label: string; glyph: string }> = {
  good: { label: 'Good', glyph: '✓' },
  'needs-improvement': { label: 'Needs improvement', glyph: '!' },
  poor: { label: 'Poor', glyph: '✕' },
}
const devices = { phone: 'Phones', desktop: 'Computers' } as const
const number = (n: number) => n.toLocaleString()

// First-party measurement on Overview (src/lib/measure.ts): how fast pages are for real visitors
// (75th percentile, Google's measure) and visits that came from AI assistants, over 28 days.
export function Measurements() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/measure', { credentials: 'include' })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || 'Measurements are unavailable.')
        setSummary(body as Summary)
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  return (
    <section className="dos-panel dos-measure" aria-labelledby="measure-title">
      <h2 id="measure-title">Visits and page speed</h2>
      <p>
        Measured on Live from real visitors over the last 28 days, without cookies and without
        anything that identifies a visitor.
      </p>
      {error && <p role="alert">{error}</p>}
      {summary && !summary.on && (
        <p className="dos-measure__note">
          Measuring is off. Turn it on in Site Settings → Analytics &amp; cookies.
        </p>
      )}
      {summary && summary.on && !summary.visits && !summary.vitals.length && (
        <p className="dos-measure__note">
          Nothing measured yet. Figures appear once visitors open pages on Live.
        </p>
      )}
      {summary && (summary.visits > 0 || summary.vitals.length > 0) && (
        <>
          <AIVisits summary={summary} />
          <Vitals summary={summary} />
        </>
      )}
    </section>
  )
}

function AIVisits({ summary }: { summary: Summary }) {
  const share = summary.visits ? Math.round((summary.aiVisits / summary.visits) * 1000) / 10 : 0
  const most = Math.max(1, ...summary.byAssistant.map((a) => a.visits))
  return (
    <div className="dos-measure__block">
      <h3>Visits from AI assistants</h3>
      <p className="dos-measure__stat">
        <strong>{number(summary.aiVisits)}</strong> of {number(summary.visits)} visits
        {summary.visits > 0 && ` (${share}%)`} came from ChatGPT, Perplexity, Claude, Copilot or
        Gemini.
      </p>
      {summary.byAssistant.length > 0 && (
        <ul className="dos-measure__bars" aria-label="Visits by assistant">
          {summary.byAssistant.map((a) => (
            <li key={a.assistant}>
              <span className="dos-measure__bar-label">{assistantLabels[a.assistant]}</span>
              <span className="dos-measure__bar-track" aria-hidden="true">
                <span
                  className="dos-measure__bar"
                  style={{ width: `${Math.max(2, (a.visits / most) * 100)}%` }}
                />
              </span>
              <span className="dos-measure__bar-value">{number(a.visits)}</span>
            </li>
          ))}
        </ul>
      )}
      {summary.aiPages.length > 0 && (
        <details>
          <summary>Pages AI assistants send visitors to ({summary.aiPages.length})</summary>
          <table className="dos-measure__table">
            <thead>
              <tr>
                <th scope="col">Page</th>
                <th scope="col">Visits</th>
                <th scope="col">From</th>
              </tr>
            </thead>
            <tbody>
              {summary.aiPages.map((page) => (
                <tr key={page.path}>
                  <td>
                    <code>{page.path}</code>
                  </td>
                  <td>{number(page.visits)}</td>
                  <td>
                    {Object.entries(page.assistants)
                      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                      .map(([name, n]) => `${assistantLabels[name as never]} ${n}`)
                      .join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  )
}

function Vitals({ summary }: { summary: Summary }) {
  const core = (['LCP', 'INP', 'CLS'] as const).filter((name) =>
    summary.vitals.some((v) => v.name === name),
  )
  return (
    <div className="dos-measure__block">
      <h3>Page speed (Core Web Vitals)</h3>
      {!core.length ? (
        <p className="dos-measure__note">No speed measurements yet.</p>
      ) : (
        <>
          <p>What three in four visits experienced or better, as Google measures it for search.</p>
          <ul className="dos-measure__vitals">
            {core.map((name) => (
              <li key={name}>
                <h4>{vitalLabels[name]!.name}</h4>
                <p className="dos-measure__about">{vitalLabels[name]!.about}</p>
                <dl>
                  {(['phone', 'desktop'] as const).map((device) => {
                    const v = summary.vitals.find((x) => x.name === name && x.device === device)
                    return (
                      <div key={device}>
                        <dt>{devices[device]}</dt>
                        <dd>
                          {v ? (
                            <>
                              <span className="dos-measure__value">{formatVital(name, v.p75)}</span>{' '}
                              <span
                                className={`dos-measure__rating dos-measure__rating--${v.rating}`}
                              >
                                <span aria-hidden="true">{ratingText[v.rating].glyph}</span>{' '}
                                {ratingText[v.rating].label}
                              </span>
                              <span className="dos-measure__samples">
                                {' '}
                                · {number(v.samples)} {v.samples === 1 ? 'visit' : 'visits'}
                              </span>
                            </>
                          ) : (
                            <span className="dos-measure__samples">Not measured yet</span>
                          )}
                        </dd>
                      </div>
                    )
                  })}
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
      {summary.slowPages.length > 0 && (
        <details>
          <summary>Pages to speed up ({summary.slowPages.length})</summary>
          <ul>
            {summary.slowPages.map((page) => (
              <li key={`${page.path}:${page.device}:${page.name}`}>
                <code>{page.path}</code>: {vitalLabels[page.name]!.name.toLowerCase()} on{' '}
                {devices[page.device].toLowerCase()} is {formatVital(page.name, page.p75)} (
                {ratingText[page.rating].label.toLowerCase()})
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
