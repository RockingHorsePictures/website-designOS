'use client'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { statusLabels } from '../lib/enquiry-csv'

// Above the enquiries list: enquiries by status, with counts, and the ones shown as a spreadsheet.
const key = 'where[status][equals]'
const list = '/admin/collections/form-submissions'

export function EnquiryFilters() {
  const active = useSearchParams().get(key)
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    for (const status of Object.keys(statusLabels))
      void fetch(
        `/api/form-submissions?${new URLSearchParams({ [key]: status, limit: '1', depth: '0' })}`,
        { credentials: 'include' },
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (live && typeof body?.totalDocs === 'number')
            setCounts((all) => ({ ...all, [status]: body.totalDocs }))
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  const shown = active && active in statusLabels ? active : null
  return (
    <div className="dos-list-tools">
      <nav className="dos-media-filters" aria-label="Enquiries by status">
        <a href={list} aria-current={shown ? undefined : 'page'}>
          All enquiries
        </a>
        {Object.entries(statusLabels).map(([status, label]) => (
          <a
            key={status}
            href={`${list}?${new URLSearchParams({ [key]: status })}`}
            aria-current={shown === status ? 'page' : undefined}
          >
            {label}
            {counts[status] !== undefined && (
              <span className="dos-media-count"> {counts[status]}</span>
            )}
          </a>
        ))}
      </nav>
      <a
        className="dos-list-download"
        href={`/api/form-submissions/export.csv${shown ? `?status=${shown}` : ''}`}
        download
      >
        Download {shown ? statusLabels[shown].toLowerCase() : 'all'} as a spreadsheet (CSV)
      </a>
    </div>
  )
}
