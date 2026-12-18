'use client'
import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { useReportWebVitals } from 'next/web-vitals'

// First-party measurement on Live (src/lib/measure.ts): Core Web Vitals and one visit per page,
// sent to /api/measure without cookies. Only the page path, the metric values, a phone/desktop
// class and, on the first page of a visit, where it came from (classified on the server and then
// discarded) are sent. Visitors who ask not to be tracked aren't measured.
type Metric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0]
const queue: Record<string, unknown>[] = []
const names = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB']
const declined = () =>
  typeof navigator !== 'undefined' &&
  (navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true)
const device = () => (window.matchMedia('(max-width: 767px)').matches ? 'phone' : 'desktop')

function flush() {
  while (queue.length) {
    const body = JSON.stringify({ events: queue.splice(0, 20) })
    if (!navigator.sendBeacon?.('/api/measure', body))
      fetch('/api/measure', { method: 'POST', body, keepalive: true, credentials: 'omit' }).catch(
        () => undefined,
      )
  }
}
// Stable, so metrics aren't reported twice (next/web-vitals).
function report(metric: Metric) {
  if (declined() || !names.includes(metric.name)) return
  const url = (metric as Metric & { navigationURL?: string }).navigationURL
  queue.push({
    t: 'vital',
    path: url ? new URL(url, location.href).pathname : location.pathname,
    name: metric.name,
    value: metric.value,
    device: device(),
  })
}

export function Measure() {
  const pathname = usePathname()
  const first = useRef(true)
  const last = useRef<string | null>(null)
  useReportWebVitals(report)
  useEffect(() => {
    if (declined() || last.current === pathname) return
    last.current = pathname
    queue.push({
      t: 'visit',
      path: pathname,
      landing: first.current,
      ref: first.current ? document.referrer || null : null,
      utm: first.current ? new URLSearchParams(location.search).get('utm_source') : null,
    })
    first.current = false
    flush()
  }, [pathname])
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', flush)
    }
  }, [])
  return null
}
