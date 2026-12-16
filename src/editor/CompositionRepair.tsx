'use client'
import { useMemo, useState } from 'react'
import {
  diagnoseComposition,
  removeSection,
  repairSectionAt,
  repairStructure,
} from './registry/diagnose'

// Shown instead of the composer when a stored composition does not match the current section
// rules (after an update, an import or a restored version). Opening it as empty would let Save
// wipe the page, so people repair or remove just the sections listed, on a copy, and save once
// everything is valid. Nothing changes until they save.
export function CompositionRepair({
  id,
  collection,
  locale,
  title,
  updatedAt,
  stored,
  back,
}: {
  id: number
  collection: 'pages' | 'blocks'
  locale: string
  title: string
  updatedAt: string
  stored: unknown
  back: string
}) {
  const [working, setWorking] = useState<unknown>(stored)
  const [changes, setChanges] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const found = useMemo(() => diagnoseComposition(working, collection), [working, collection])
  const thing = collection === 'blocks' ? 'reusable block' : 'page'
  const apply = (next: unknown, change: string) => {
    setWorking(next)
    setChanges((list) => [...list, change])
    setMessage('')
  }

  async function save() {
    if (found.state !== 'valid') return
    setBusy(true)
    const res = await fetch(`/api/composition/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ composition: found.composition, updatedAt, collection, locale }),
    })
    const body = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok)
      return setMessage(
        res.status === 409
          ? 'Someone changed this in another window. Reload to see their version, then repair it again.'
          : body.error || 'The repair could not be saved. Try again.',
      )
    window.location.reload()
  }

  return (
    <main className="dos-repair">
      <a className="composer-back" href={back}>
        <span aria-hidden="true">←</span> {collection === 'blocks' ? 'Block' : 'Page'} settings
      </a>
      <h1>“{title}” needs a repair before it can be edited</h1>
      <p>
        Some of this {thing}&rsquo;s sections don&rsquo;t match what this version of the website
        accepts. This can happen after an update, an import or restoring an old version. Nothing has
        been changed. Repair or remove only the sections listed; every other section stays exactly
        as it is. Changes are saved as a draft when you choose Save.
      </p>

      {found.state === 'invalid' && found.structure.length > 0 && (
        <section className="dos-repair-item" aria-label="The page as a whole">
          <h2>The {thing} as a whole</h2>
          <ul>
            {found.structure.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          <button
            type="button"
            className="repair-button"
            onClick={() => apply(repairStructure(working), 'Repaired the structure')}
          >
            Repair the structure
          </button>
          <p className="repair-note">
            Keeps every section and its settings; removes anything stored beside them and gives
            repeated section IDs new ones.
          </p>
        </section>
      )}

      {found.state === 'invalid' &&
        found.sections.map((section) => {
          const name = `Section ${section.index + 1} of ${found.total}: ${section.label}${section.heading ? ` “${section.heading}”` : ''}`
          return (
            <section
              key={`${section.index}-${section.type}`}
              className="dos-repair-item"
              aria-label={name}
            >
              <h2>{name}</h2>
              <ul>
                {section.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
              <div className="dos-repair-actions">
                {section.repairable && (
                  <button
                    type="button"
                    className="repair-button"
                    onClick={() =>
                      apply(repairSectionAt(working, section.index), `Repaired ${name}`)
                    }
                  >
                    Repair
                  </button>
                )}
                <button
                  type="button"
                  className="repair-button"
                  onClick={() => apply(removeSection(working, section.index), `Removed ${name}`)}
                >
                  Remove this section
                </button>
              </div>
              <p className="repair-note">
                {section.repairable
                  ? 'Repair puts only the settings listed back to their starting values and keeps everything else in the section.'
                  : 'This section cannot be repaired here. Remove it, or ask your developer to restore it from an earlier version.'}
              </p>
            </section>
          )
        })}

      {changes.length > 0 && (
        <section className="dos-repair-item" aria-label="Your changes">
          <h2>Your changes (not saved yet)</h2>
          <ol>
            {changes.map((change, i) => (
              <li key={i}>{change}</li>
            ))}
          </ol>
          <button
            type="button"
            className="repair-link"
            onClick={() => {
              setWorking(stored)
              setChanges([])
            }}
          >
            Undo my changes
          </button>
        </section>
      )}

      <div className="dos-repair-save" role="status">
        {found.state === 'valid' ? (
          <>
            <p>Every section is valid now.</p>
            <button
              type="button"
              className="composer-save"
              disabled={busy}
              onClick={() => void save()}
            >
              Save and open the composer
            </button>
          </>
        ) : (
          <p>
            {found.state === 'invalid'
              ? `${found.sections.length + (found.structure.length ? 1 : 0)} left to repair or remove before you can save.`
              : ''}
          </p>
        )}
      </div>
      {message && (
        <p role="alert" className="repair-error">
          {message}
        </p>
      )}
    </main>
  )
}
