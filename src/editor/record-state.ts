'use client'
import { useEffect, useState } from 'react'
import { publicationEvent } from './publication-event'

// One record's place on the path (src/app/api/publication/record), for its edit screen and the
// composer. Fetched again when `version` changes (a save) and when Preview or Live changes.
export type RecordState = {
  preview: string | null
  live: string | null
  sinceLive: 'added' | 'changed' | null
  sincePreview: boolean
}
export function useRecordState(
  collection: string | undefined,
  id: string | number | undefined | null,
  locale: string | undefined,
  version = '',
) {
  const [record, setRecord] = useState<RecordState | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const again = () => setTick((n) => n + 1)
    window.addEventListener(publicationEvent, again)
    return () => window.removeEventListener(publicationEvent, again)
  }, [])
  useEffect(() => {
    if (!collection || id === undefined || id === null) return
    const controller = new AbortController()
    const query = new URLSearchParams({
      collection,
      id: String(id),
      ...(locale ? { locale } : {}),
    })
    fetch(`/api/publication/record?${query}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => value && !value.codePreview && setRecord(value))
      .catch(() => {})
    return () => controller.abort()
  }, [collection, id, locale, version, tick])
  return record
}
// /preview + the page's address; the home page is /preview itself.
export const previewHref = (path: string) => `/preview${path === '/' ? '' : path}`
