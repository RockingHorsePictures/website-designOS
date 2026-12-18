'use client'
import { useState } from 'react'
import { useDocumentInfo, useForm, useLocale } from '@payloadcms/ui'
import type { Finding } from '../lib/quality'
import { areaOf, areas, fixTarget, pageScore } from '../lib/page-score'
import { ScoreCard } from './ScoreCard'
import { goToField } from './go-to-field'
import { SuggestionsPanel } from './Suggestions'

const levels = [
  ['blocker', 'Must fix'],
  ['warning', 'Should fix'],
  ['recommendation', 'Suggestions'],
] as const
const areaLabel = Object.fromEntries(areas.map((a) => [a.key, a.label]))

export function QualityPanel() {
  const { id, collectionSlug } = useDocumentInfo()
  const { getData } = useForm()
  const locale = useLocale()
  const [findings, setFindings] = useState<Finding[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [schema, setSchema] = useState<unknown>(null)
  const [missing, setMissing] = useState('')
  const fix = (f: Finding) => {
    const target = fixTarget(f.field, collectionSlug ?? '')
    if (target?.kind === 'composer')
      return id ? (
        <a className="dos-fix" href={`/editor/${id}`}>
          Open in the composer
        </a>
      ) : null
    if (target?.kind !== 'field') return null
    return (
      <button
        type="button"
        className="dos-fix"
        onClick={async () => setMissing((await goToField(target.path)) ? '' : target.path)}
      >
        Go to field
      </button>
    )
  }
  return (
    <div className="dos-quality">
      <h3>Page check</h3>
      <p>
        Scores this page for search (SEO), for answers that search and AI assistants can quote
        (AEO), and for claims they can trust (GEO). It checks content, accessibility, search details
        and sections, and the page against Search Strategy: claims never to make, words to use, and
        the questions and purpose set above. Warnings and suggestions don’t stop publishing. A
        person still reviews the facts.
      </p>
      <button
        type="button"
        className="dos-button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          setMissing('')
          try {
            const res = await fetch('/api/quality', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                collection: collectionSlug,
                id,
                locale: locale?.code,
                data: getData(),
              }),
            })
            const result = await res.json()
            if (!res.ok) throw new Error(result.error || 'The check failed.')
            setFindings(result.findings)
            setSchema(result.schema)
          } catch (e) {
            setError(e instanceof Error ? e.message : 'The check failed.')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Checking…' : findings ? 'Check again' : 'Check this page'}
      </button>
      {error && <p role="alert">{error}</p>}
      {missing && (
        <p role="status">
          That field isn’t on this screen. It may be hidden for this kind of page or your role.
        </p>
      )}
      <div aria-live="polite">
        {findings && (
          <>
            <ScoreCard score={pageScore(findings)} />
            {!findings.length && <p>No issues found by these automated checks.</p>}
            {levels.map(([level, heading]) => {
              const items = findings.filter((f) => f.level === level)
              if (!items.length) return null
              return (
                <section key={level} className={`dos-quality__level dos-quality__level--${level}`}>
                  <h4>
                    {heading} ({items.length})
                  </h4>
                  <ul>
                    {items.map((f, i) => (
                      <li key={i}>
                        <span className="dos-area">{areaLabel[areaOf(f)]}</span> {f.message}{' '}
                        {fix(f)}
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </>
        )}
      </div>
      {schema ? (
        <details>
          <summary>Generated structured data preview</summary>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(schema, null, 2)}</pre>
        </details>
      ) : null}
      <SuggestionsPanel />
    </div>
  )
}
