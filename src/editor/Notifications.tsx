'use client'
import { useAuth } from '@payloadcms/ui'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Notification } from '../lib/notifications'

// The bell in the admin header: new enquiries, unlock requests, AI changes to review, and others'
// publishing and sign-offs (src/lib/notifications.ts). Checks every minute while the tab is open.
const labels: Record<Notification['kind'], string> = {
  enquiry: 'Enquiry',
  'unlock-request': 'Unlock request',
  'ai-change': 'AI change',
  publishing: 'Publishing',
  'sign-off': 'Approval',
  'site-health': 'Site health',
  'server-error': 'Server error',
}
const when = (at: string) => {
  const minutes = Math.round((Date.now() - new Date(at).getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}

export function NotificationBell() {
  const { user } = useAuth()
  const [data, setData] = useState<{ items: Notification[]; unread: number } | null>(null)
  const [open, setOpen] = useState(false)
  // Unread when the panel opened: still marked until it closes.
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  // Where the panel starts on phones, where it is pinned to the screen (src/styles/admin.css).
  const [top, setTop] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const role = (user as { role?: string } | null)?.role

  const load = useCallback(async () => {
    const response = await fetch('/api/notifications', { cache: 'no-store' }).catch(() => null)
    if (response?.ok) setData(await response.json())
  }, [])
  useEffect(() => {
    if (!user || role === 'ai') return
    let stopped = false
    const tick = () => {
      if (!stopped && document.visibilityState === 'visible') void load()
    }
    const first = setTimeout(tick, 0)
    const timer = setInterval(tick, 60_000)
    return () => {
      stopped = true
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [user, role, load])
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !panel.current?.contains(event.target as Node)
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  if (!user || role === 'ai' || !data) return null

  const toggle = async () => {
    if (open) return setOpen(false)
    const unread = data.items.slice(0, data.unread).map((item) => item.id)
    setFresh(new Set(unread))
    setTop(Math.round(panel.current?.getBoundingClientRect().bottom ?? 0) + 8)
    setOpen(true)
    if (data.unread) {
      setData({ ...data, unread: 0 })
      await fetch('/api/notifications', { method: 'POST' }).catch(() => null)
    }
  }
  return (
    <div className="dos-bell" ref={panel}>
      <button
        type="button"
        className="dos-bell__button"
        aria-expanded={open}
        aria-controls="dos-bell-panel"
        aria-label={data.unread ? `Notifications, ${data.unread} new` : 'Notifications'}
        onClick={() => void toggle()}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path
            d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Zm4 4a2 2 0 0 0 4 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
        {data.unread > 0 && (
          <span className="dos-bell__count" aria-hidden="true">
            {data.unread > 9 ? '9+' : data.unread}
          </span>
        )}
      </button>
      {open && (
        <div
          id="dos-bell-panel"
          className="dos-bell__panel"
          role="region"
          aria-label="Notifications"
          style={{ '--dos-bell-top': `${top}px` } as CSSProperties}
        >
          <h2>Notifications</h2>
          {data.items.length ? (
            <ul>
              {data.items.map((item) => (
                <li key={item.id} data-new={fresh.has(item.id) || undefined}>
                  <a href={item.href}>
                    <small>
                      {labels[item.kind]} · {when(item.at)}
                      {fresh.has(item.id) && <span className="dos-bell__new"> · New</span>}
                    </small>
                    <span>{item.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing in the last 30 days.</p>
          )}
        </div>
      )}
    </div>
  )
}
