'use client'
import { useEffect, useState } from 'react'
import {
  indexed,
  type BingData,
  type Gap,
  type GoogleData,
  type QueryRow,
  type SearchData,
  type Totals,
} from '../lib/search-data'

type Response = {
  google: { serviceAccount: string; property: string } | null
  bing: { site: string } | null
  problems: string[]
  at: string | null
  search: SearchData | null
  canAdd: boolean
}
const number = (n: number) => n.toLocaleString()
const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`
const date = (d: string) =>
  new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  })
const gapField = { question: 'Questions clients ask', topic: 'Topics to be known for' }

// Search Console and Bing Webmaster Tools on Overview (src/lib/search-run.ts): what people search
// for, whether pages are indexed, and searches no page serves yet, each with "Add to Search
// Strategy" so a person decides (owner decision 2026-12-17).
export function SearchPerformance() {
  const [data, setData] = useState<Response | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/search-data', { credentials: 'include' })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || 'Search data is unavailable.')
        setData(body as Response)
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])
  const search = data?.search
  return (
    <section className="dos-panel dos-measure dos-search" aria-labelledby="search-title">
      <h2 id="search-title">Search</h2>
      <p>
        What people search for on Google and Bing before they find the site, fetched with the daily
        check
        {search ? ` for ${date(search.from)} to ${date(search.to)}` : ''}. Search engines report
        about two days late.
      </p>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <Connections data={data} />
          {search && (
            <>
              <Engines search={search} />
              <Indexing google={search.google} bing={search.bing} />
              <Gaps gaps={search.gaps} canAdd={data.canAdd} />
            </>
          )}
          {!search && (data.google || data.bing) && (
            <p className="dos-measure__note">
              Connected. Figures appear after the next daily check.
            </p>
          )}
        </>
      )}
    </section>
  )
}

function Connections({ data }: { data: Response }) {
  const google = data.search?.google
  const bing = data.search?.bing
  return (
    <div className="dos-measure__block">
      <h3>Connections</h3>
      <ul className="dos-search__connections">
        <li>
          <strong>Google Search Console:</strong>{' '}
          {data.google ? `connected to ${data.google.property}` : 'not connected'}
          {google?.error && <span className="dos-search__problem"> {google.error}</span>}
        </li>
        <li>
          <strong>Bing Webmaster Tools:</strong>{' '}
          {data.bing ? `connected to ${data.bing.site}` : 'not connected'}
          {bing?.error && <span className="dos-search__problem"> {bing.error}</span>}
        </li>
        {data.problems.map((p) => (
          <li key={p} className="dos-search__problem">
            {p}
          </li>
        ))}
      </ul>
      {(!data.google || !data.bing) && (
        <details>
          <summary>How to connect</summary>
          <p>Whoever manages the hosting adds these settings once:</p>
          <ul>
            {!data.google && (
              <li>
                <strong>Google:</strong> in Google Cloud, enable the Search Console API, create a
                service account and download its JSON key. Put the key in{' '}
                <code>GOOGLE_SEARCH_CONSOLE_CREDENTIALS</code>. Then, in Search Console → Settings →
                Users and permissions, add the service account’s email with Restricted permission.
                For a domain property, also set <code>GOOGLE_SEARCH_CONSOLE_PROPERTY</code> to{' '}
                <code>sc-domain:</code> and the domain.
              </li>
            )}
            {!data.bing && (
              <li>
                <strong>Bing:</strong> in Bing Webmaster Tools → Settings → API access, create an
                API key and put it in <code>BING_WEBMASTER_API_KEY</code>.
              </li>
            )}
          </ul>
        </details>
      )}
    </div>
  )
}

function Engines({ search }: { search: SearchData }) {
  const engines = [
    ['Google', search.google],
    ['Bing', search.bing],
  ] as const
  const shown = engines.filter(([, e]) => e && !e.error)
  if (!shown.length) return null
  return (
    <div className="dos-measure__block">
      <h3>Searches that showed the site</h3>
      <ul className="dos-measure__vitals">
        {shown.map(([name, e]) => (
          <li key={name}>
            <h4>{name}</h4>
            <TotalsList totals={e!.totals} />
          </li>
        ))}
      </ul>
      {shown.map(([name, e]) =>
        e!.queries.length ? (
          <details key={name}>
            <summary>
              Top searches on {name} ({e!.queries.length})
            </summary>
            <QueryTable rows={e!.queries} />
          </details>
        ) : null,
      )}
    </div>
  )
}

function TotalsList({ totals }: { totals: Totals | null }) {
  if (!totals) return <p className="dos-measure__samples">No searches yet.</p>
  return (
    <dl>
      <div>
        <dt>Clicks</dt>
        <dd className="dos-measure__value">{number(totals.clicks)}</dd>
      </div>
      <div>
        <dt>Times shown</dt>
        <dd className="dos-measure__value">{number(totals.impressions)}</dd>
      </div>
      <div>
        <dt>Average position</dt>
        <dd className="dos-measure__value">{totals.position.toFixed(1)}</dd>
      </div>
    </dl>
  )
}

function QueryTable({ rows }: { rows: QueryRow[] }) {
  return (
    <table className="dos-measure__table">
      <thead>
        <tr>
          <th scope="col">Search</th>
          <th scope="col">Clicks</th>
          <th scope="col">Shown</th>
          <th scope="col">Position</th>
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 25).map((r) => (
          <tr key={r.query}>
            <td>{r.query}</td>
            <td>{number(r.clicks)}</td>
            <td>{number(r.impressions)}</td>
            <td>{r.position.toFixed(1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Indexing({ google, bing }: { google: GoogleData | null; bing: BingData | null }) {
  const inspected = google && !google.error ? google.inspections : []
  const missing = inspected.filter((i) => !indexed(i))
  const sitemaps = google && !google.error ? google.sitemaps : []
  const crawl = bing && !bing.error ? bing.crawl : null
  if (!inspected.length && !sitemaps.length && !crawl) return null
  return (
    <div className="dos-measure__block">
      <h3>Indexing</h3>
      <ul className="dos-search__facts">
        {inspected.length > 0 && (
          <li>
            Google has indexed <strong>{number(inspected.length - missing.length)}</strong> of the{' '}
            {number(inspected.length)} pages it was asked about (up to 20 a day, oldest first).
          </li>
        )}
        {sitemaps.map((s) => (
          <li key={s.path}>
            Google read the sitemap {s.lastDownloaded ? `on ${date(s.lastDownloaded)}` : 'not yet'}:{' '}
            {count(s.submitted, 'address', 'addresses')}
            {s.errors || s.warnings
              ? `, ${count(s.errors, 'error', 'errors')} and ${count(s.warnings, 'warning', 'warnings')}.`
              : ', no problems.'}
          </li>
        ))}
        {crawl && (
          <li>
            Bing has <strong>{number(crawl.inIndex)}</strong>{' '}
            {crawl.inIndex === 1 ? 'page' : 'pages'} in its index. On {date(crawl.date)} it found{' '}
            {count(crawl.code4xx, 'missing page', 'missing pages')},{' '}
            {count(crawl.code5xx, 'server error', 'server errors')} and{' '}
            {count(crawl.blocked, 'page', 'pages')} blocked by robots.txt.
          </li>
        )}
      </ul>
      {missing.length > 0 && (
        <details>
          <summary>Pages Google hasn’t indexed ({missing.length})</summary>
          <ul>
            {missing.map((i) => (
              <li key={i.path}>
                <code>{i.path}</code>: {i.coverage || 'not indexed'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function Gaps({ gaps, canAdd }: { gaps: Gap[]; canAdd: boolean }) {
  const [added, setAdded] = useState<Record<string, string>>({})
  async function add(gap: Gap) {
    const res = await fetch('/api/search-data/strategy', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: gap.kind, text: gap.text }),
    })
    const body = await res.json().catch(() => ({}))
    setAdded((a) => ({
      ...a,
      [gap.text]: !res.ok
        ? body.error || 'It couldn’t be added.'
        : body.result === 'already'
          ? 'Already in the Search Strategy'
          : `Added to ${gapField[gap.kind]}`,
    }))
  }
  return (
    <div className="dos-measure__block">
      <h3>Searches no page serves yet ({gaps.length})</h3>
      {!gaps.length ? (
        <p className="dos-measure__note">None: every frequent search is answered or ranks well.</p>
      ) : (
        <>
          <p>
            Questions people ask that no page answers, and searches where the site appears only
            after the first page. Add one to the Search Strategy to plan a page or an answer; Site
            health then tracks it.
          </p>
          <ul className="dos-search__gaps">
            {gaps.map((gap) => (
              <li key={gap.text}>
                <span>
                  <strong>{gap.text}</strong>{' '}
                  <span className="dos-measure__samples">
                    {gap.kind === 'question' ? 'Question' : `Position ${gap.position.toFixed(1)}`} ·
                    shown {count(gap.impressions, 'time', 'times')} on{' '}
                    {gap.engines.map((e) => (e === 'google' ? 'Google' : 'Bing')).join(' and ')}
                  </span>
                </span>
                {added[gap.text] ? (
                  <span role="status" className="dos-search__added">
                    {added[gap.text]}
                  </span>
                ) : (
                  canAdd && (
                    <button
                      type="button"
                      className="dos-button dos-button--small"
                      aria-label={`Add to Search Strategy: ${gap.text}`}
                      title={`Adds it to ${gapField[gap.kind]}`}
                      onClick={() => add(gap)}
                    >
                      Add to Search Strategy
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
