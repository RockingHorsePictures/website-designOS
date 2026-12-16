'use client'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

// Above the media list: one click to the images that still need a description, or whose
// description AI wrote and a person should check (altSource, set by src/cms/hooks/media.ts).
const filters = [
  { source: 'needs-review', label: 'Needs a description' },
  { source: 'ai-draft', label: 'Written by AI: check it' },
] as const
const key = 'where[altSource][equals]'

export function MediaFilters() {
  const active = useSearchParams().get(key)
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    for (const { source } of filters)
      void fetch(`/api/media?${new URLSearchParams({ [key]: source, limit: '1', depth: '0' })}`, {
        credentials: 'include',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (live && typeof body?.totalDocs === 'number')
            setCounts((all) => ({ ...all, [source]: body.totalDocs }))
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return (
    <nav className="dos-media-filters" aria-label="Image descriptions">
      <a href="/admin/collections/media" aria-current={active ? undefined : 'page'}>
        All images
      </a>
      {filters.map(({ source, label }) => (
        <a
          key={source}
          href={`/admin/collections/media?${new URLSearchParams({ [key]: source })}`}
          aria-current={active === source ? 'page' : undefined}
        >
          {label}
          {counts[source] !== undefined && (
            <span className="dos-media-count"> {counts[source]}</span>
          )}
        </a>
      ))}
    </nav>
  )
}
