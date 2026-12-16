'use client'
import { useState, type FormEvent } from 'react'
import type { ApplyResult, RecordPlan } from '../lib/find-replace'

type Options = { find: string; replace: string; matchCase: boolean; wholeWord: boolean }
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function FindReplace() {
  const [options, setOptions] = useState<Options>({
    find: '',
    replace: '',
    matchCase: false,
    wholeWord: false,
  })
  // The options the results were found with: applying always uses these.
  const [searched, setSearched] = useState<Options | null>(null)
  const [records, setRecords] = useState<RecordPlan[] | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<ApplyResult | null>(null)

  const call = async (body: object) => {
    const locale = new URLSearchParams(window.location.search).get('locale')
    const response = await fetch('/api/find-replace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, ...(locale ? { locale } : {}) }),
    })
    const value = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(value.error || 'Something went wrong. Try again.')
    return value
  }
  const find = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setDone(null)
    setConfirming(false)
    try {
      const value = (await call({ action: 'preview', ...options })) as { records: RecordPlan[] }
      setRecords(value.records)
      setSearched(options)
      setChosen(
        new Set(value.records.filter((r) => r.fields.some((f) => f.count)).map((r) => r.key)),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const apply = async () => {
    if (!records || !searched) return
    setBusy(true)
    setError('')
    try {
      const value = (await call({
        action: 'apply',
        ...searched,
        records: records
          .filter((r) => chosen.has(r.key))
          .map((r) => ({ key: r.key, updatedAt: r.updatedAt })),
      })) as ApplyResult
      setDone(value)
      setRecords(null)
      setConfirming(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const changes = (records || [])
    .filter((r) => chosen.has(r.key))
    .reduce((n, r) => n + r.fields.reduce((m, f) => m + f.count, 0), 0)
  const kept = (records || []).reduce((n, r) => n + r.fields.reduce((m, f) => m + f.blocked, 0), 0)
  const set = (patch: Partial<Options>) => {
    setOptions({ ...options, ...patch })
    setConfirming(false)
  }
  return (
    <div className="dos-find__tool">
      <form onSubmit={find} className="dos-find__form">
        <label>
          Find
          <input
            value={options.find}
            onChange={(e) => set({ find: e.target.value })}
            required
            minLength={2}
            maxLength={200}
          />
        </label>
        <label>
          Replace with
          <input
            value={options.replace}
            onChange={(e) => set({ replace: e.target.value })}
            maxLength={500}
          />
        </label>
        <div className="dos-find__options">
          <label>
            <input
              type="checkbox"
              checked={options.matchCase}
              onChange={(e) => set({ matchCase: e.target.checked })}
            />{' '}
            Match case
          </label>
          <label>
            <input
              type="checkbox"
              checked={options.wholeWord}
              onChange={(e) => set({ wholeWord: e.target.checked })}
            />{' '}
            Whole words only
          </label>
        </div>
        <button type="submit" className="dos-button" disabled={busy}>
          {busy && !records ? 'Finding…' : 'Find'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {done && (
        <div role="status" className="dos-find__done">
          <p>
            Changed {plural(done.changed.length, 'record')}. They&rsquo;re in your workspace: save
            to Preview to check them on the site.
          </p>
          {done.skipped.length > 0 && (
            <>
              <p>Not changed:</p>
              <ul>
                {done.skipped.map((s) => (
                  <li key={s.key}>
                    {s.title}: {s.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {records && searched && (
        <section aria-labelledby="dos-find-results">
          <h2 id="dos-find-results">
            {records.length
              ? `${plural(records.length, 'record')} with “${searched.find}”`
              : `“${searched.find}” isn’t used anywhere find and replace can change.`}
          </h2>
          {kept > 0 && (
            <p className="dos-find__kept">
              {plural(kept, 'match', 'matches')} in locked fields or sections will stay as they are.
            </p>
          )}
          <ul className="dos-find__list">
            {records.map((record) => {
              const changeable = record.fields.some((f) => f.count)
              return (
                <li key={record.key}>
                  <label className="dos-find__record">
                    <input
                      type="checkbox"
                      disabled={!changeable}
                      checked={chosen.has(record.key)}
                      onChange={(e) => {
                        const next = new Set(chosen)
                        if (e.target.checked) next.add(record.key)
                        else next.delete(record.key)
                        setChosen(next)
                        setConfirming(false)
                      }}
                    />
                    <span>
                      <strong>{record.title}</strong> <small>{record.kind}</small>
                    </span>
                  </label>
                  <a href={record.href} target="_blank" rel="noreferrer">
                    Open ↗
                  </a>
                  <ul>
                    {record.fields.map((field) => (
                      <li key={field.field}>
                        <span className="dos-find__field">{field.label}</span>{' '}
                        {field.locked ? (
                          <em>Locked: won&rsquo;t change</em>
                        ) : (
                          <>
                            {plural(field.count, 'change')}
                            {field.blocked > 0 &&
                              `, ${field.blocked} in locked sections won’t change`}
                          </>
                        )}
                        {!field.locked &&
                          field.examples.map((example, i) => (
                            <p key={i} className="dos-find__example">
                              <del>
                                <span className="dos-visually-hidden">Before: </span>
                                {example.before}
                              </del>
                              <ins>
                                <span className="dos-visually-hidden">After: </span>
                                {example.after}
                              </ins>
                            </p>
                          ))}
                      </li>
                    ))}
                  </ul>
                </li>
              )
            })}
          </ul>
          {changes > 0 &&
            (confirming ? (
              <div className="dos-find__confirm" role="group" aria-label="Confirm">
                <p>
                  {searched.replace ? 'Replace' : 'Remove'} {plural(changes, 'match', 'matches')} in{' '}
                  {plural(chosen.size, 'record')}
                  {searched.replace ? ` with “${searched.replace}”` : ''}? Each record keeps its
                  history, so you can restore an earlier version.
                </p>
                <button
                  type="button"
                  className="dos-button dos-button--primary"
                  onClick={apply}
                  disabled={busy}
                >
                  {busy ? 'Replacing…' : 'Replace'}
                </button>{' '}
                <button type="button" className="dos-button" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="dos-button dos-button--primary"
                onClick={() => setConfirming(true)}
              >
                Replace in {plural(chosen.size, 'record')}…
              </button>
            ))}
        </section>
      )}
    </div>
  )
}
