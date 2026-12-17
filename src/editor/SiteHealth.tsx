'use client'
import { useState } from 'react'
import type { SiteAudit } from '../lib/site-audit'
import { areas } from '../lib/page-score'
import { HealthHistory } from './HealthHistory'

const headings = { blocker: 'Must fix', warning: 'Should fix', recommendation: 'Suggestions' }

// Whole-site checks an owner can act on in the CMS, without AI. AI audits add judgement on top.
export function SiteHealth() {
  const [report, setReport] = useState<SiteAudit | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <section className="dos-panel dos-site-health" aria-labelledby="site-health-title">
      <div className="dos-panel-head">
        <div>
          <h2 id="site-health-title">Site health</h2>
          <p>
            Checks every page for missing search details, broken internal links, unlinked pages,
            image descriptions, unsupported or prohibited claims, and questions clients ask that no
            page answers. It reads your saved workspace; the daily check also crawls Live.
          </p>
        </div>
      </div>
      <HealthHistory />
      <div className="dos-panel-head dos-health-full">
        <div>
          <h3>Full report</h3>
          <p>Every finding on every page, from your saved workspace as it is now.</p>
        </div>
        <button
          type="button"
          className="dos-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError('')
            try {
              const res = await fetch('/api/site-health')
              const result = await res.json()
              if (!res.ok) throw new Error(result.error || 'The check failed.')
              setReport(result)
            } catch (e) {
              setError(e instanceof Error ? e.message : 'The check failed.')
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Checking…' : report ? 'Check again' : 'Check the whole site'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {report && (
          <>
            <p className="dos-health-score">
              <strong>{report.score}</strong>/100 · {report.counts.blocker} must fix ·{' '}
              {report.counts.warning} should fix · {report.counts.recommendation} suggestions
            </p>
            {!report.findings.length && <p>No issues found by these automated checks.</p>}
            {(['blocker', 'warning', 'recommendation'] as const).map((level) => {
              const items = report.findings.filter((f) => f.level === level)
              if (!items.length) return null
              return (
                <details key={level} open={level !== 'recommendation'}>
                  <summary>
                    {headings[level]} ({items.length})
                  </summary>
                  <ul>
                    {items.map((f, i) => (
                      <li key={i}>
                        <strong>{f.admin ? <a href={f.admin}>{f.target}</a> : f.target}</strong>
                        {' — '}
                        {f.message}
                        {f.fix && f.fix !== f.admin && (
                          <>
                            {' '}
                            <a className="dos-fix" href={f.fix}>
                              {f.fix.startsWith('/editor/')
                                ? 'Open in the composer'
                                : 'Go to field'}
                            </a>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )
            })}
            {report.pages.length > 0 && (
              <details className="dos-page-scores">
                <summary>Pages by score ({report.pages.length})</summary>
                <p>
                  Each page’s check, lowest first. Search (SEO) is how search engines find and show
                  it, Answers (AEO) how easily assistants can quote it, Trust (GEO) whether its
                  claims are backed by approved facts.
                </p>
                <div
                  className="dos-table-scroll"
                  role="region"
                  aria-label="Page scores"
                  tabIndex={0}
                >
                  <table>
                    <caption className="dos-visually-hidden">Page scores</caption>
                    <thead>
                      <tr>
                        <th scope="col">Page</th>
                        <th scope="col">Overall</th>
                        {areas.map((a) => (
                          <th key={a.key} scope="col" title={a.description}>
                            {a.label}
                          </th>
                        ))}
                        <th scope="col">Issues</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.pages.map((p) => (
                        <tr key={p.admin}>
                          <th scope="row">
                            <a href={p.admin}>{p.target}</a>
                          </th>
                          <td>
                            <strong>{p.score}</strong>
                          </td>
                          {areas.map((a) => (
                            <td key={a.key}>{p.areas[a.key]}</td>
                          ))}
                          <td>
                            {p.findings
                              ? `${p.counts.blocker} must · ${p.counts.warning} should · ${p.counts.recommendation} suggested`
                              : 'None'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  )
}
