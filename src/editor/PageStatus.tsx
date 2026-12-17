'use client'
import { useDocumentInfo, useLocale } from '@payloadcms/ui'
import type { DefaultCellComponentProps } from 'payload'
import { useEffect, useState } from 'react'
import { publicationEvent } from './publication-event'
import { previewHref, useRecordState } from './record-state'
import { goToField } from './go-to-field'

// Per-page awareness (src/lib/site-state.ts): on edit screens, where this page is in Preview and
// on Live; in lists, which records changed since Live.

export function PageLinks() {
  const { id } = useDocumentInfo()
  return (
    <>
      <FixFromAddress />
      {id ? <Links /> : null}
    </>
  )
}

// Site health links to a finding's field with `?fix=<field path>` (src/lib/page-score.ts).
function FixFromAddress() {
  useEffect(() => {
    const path = new URLSearchParams(window.location.search).get('fix')
    if (!path) return
    const timer = setTimeout(() => void goToField(path), 300)
    return () => clearTimeout(timer)
  }, [])
  return null
}

function Links() {
  const { id, collectionSlug, savedDocumentData } = useDocumentInfo()
  const locale = useLocale()
  const record = useRecordState(
    collectionSlug,
    id,
    locale?.code,
    String(savedDocumentData?.updatedAt ?? ''),
  )
  const composer =
    collectionSlug === 'pages'
      ? `/editor/${id}${locale?.code ? `?locale=${locale.code}` : ''}`
      : null
  return (
    <section className="dos-page-links" aria-label="This page on the site">
      <h3>On the site</h3>
      {record && (
        <p className="dos-page-links-state">
          {record.sincePreview
            ? 'Saved edits are not in Preview yet.'
            : record.sinceLive === 'added'
              ? 'Not on Live yet.'
              : record.sinceLive
                ? 'Changed since Live.'
                : 'Live shows this version.'}
        </p>
      )}
      <ul>
        <li>
          {record?.preview ? (
            <a href={previewHref(record.preview)} target="_blank" rel="noreferrer">
              Open in Preview ↗
            </a>
          ) : (
            <span className="dos-muted">Not in Preview yet</span>
          )}
        </li>
        <li>
          {record?.live ? (
            <a href={record.live} target="_blank" rel="noreferrer">
              Open on Live ↗
            </a>
          ) : (
            <span className="dos-muted">Not on Live yet</span>
          )}
        </li>
        {composer && (
          <li>
            <a href={composer}>Edit this page in the composer</a>
          </li>
        )}
      </ul>
    </section>
  )
}

// One request per list, shared by its rows (they render together), and again after a few seconds
// or once Preview or Live changes.
let sinceLive: Promise<Map<string, 'added' | 'changed'>> | null = null
let fetchedAt = 0
function changedSinceLive() {
  if (Date.now() - fetchedAt > 3000) sinceLive = null
  if (!sinceLive) fetchedAt = Date.now()
  sinceLive ??= fetch('/api/publication/changes')
    .then((response) => (response.ok ? response.json() : null))
    .then(
      (value: { sinceLive?: { key: string; kind: 'added' | 'changed' }[] } | null) =>
        new Map((value?.sinceLive ?? []).map((entry) => [entry.key, entry.kind])),
    )
    .catch(() => new Map())
  return sinceLive
}
if (typeof window !== 'undefined')
  window.addEventListener(publicationEvent, () => {
    sinceLive = null
  })

export function ChangedCell({ rowData, collectionSlug }: DefaultCellComponentProps) {
  const [kind, setKind] = useState<'added' | 'changed' | null | undefined>(undefined)
  useEffect(() => {
    let current = true
    void changedSinceLive().then((map) => {
      if (current) setKind(map.get(`${collectionSlug}:${rowData.id}`) ?? null)
    })
    return () => {
      current = false
    }
  }, [collectionSlug, rowData.id])
  if (!kind) return null
  return (
    <span className={`dos-change-kind dos-change-kind--${kind}`}>
      {kind === 'added' ? 'Not on Live yet' : 'Changed since Live'}
    </span>
  )
}
