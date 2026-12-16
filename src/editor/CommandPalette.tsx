'use client'
import { useAuth, useNav } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import type { AdminHit } from '../lib/admin-search'
import { matchCommands, paletteCommands } from './palette-commands'

// The command palette: Ctrl+K (⌘K on a Mac) anywhere in the admin, or the Search button in the
// side menu. Type to jump to a screen, start something new, or find content anywhere on the site
// (src/lib/admin-search.ts). It only opens screens: nothing is published, approved or deleted
// from here.
const openEvent = 'dos:open-palette'
type Item = {
  id: string
  group: string
  label: string
  detail?: string
  href: string
  newTab?: boolean
}

// At the top of the side menu.
export function MenuPaletteButton() {
  const { user } = useAuth()
  if (!user || (user as { role?: string }).role === 'ai') return null
  return <PaletteButton />
}

// In the header on wider screens; phones use the one in the side menu.
export function HeaderPaletteButton() {
  const { user } = useAuth()
  if (!user || (user as { role?: string }).role === 'ai') return null
  return <PaletteButton compact />
}

export function CommandPaletteProvider({ children }: { children?: ReactNode }) {
  return (
    <>
      {children}
      <CommandPalette />
    </>
  )
}

export function PaletteButton({ compact = false }: { compact?: boolean }) {
  const { navOpen, setNavOpen } = useNav()
  const mac = useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  )
  return (
    <button
      type="button"
      className={`dos-palette-button${compact ? ' dos-palette-button--header' : ''}`}
      aria-label={compact ? 'Search and go to…' : undefined}
      onClick={() => {
        // On phones the side menu covers the page: close it behind the palette.
        if (!compact && navOpen && window.matchMedia('(max-width: 768px)').matches)
          setNavOpen(false)
        window.dispatchEvent(new Event(openEvent))
      }}
      aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
    >
      <span aria-hidden={compact || undefined}>{compact ? 'Search' : 'Search and go to…'}</span>
      <kbd aria-hidden="true">{mac ? '⌘K' : 'Ctrl K'}</kbd>
    </button>
  )
}

function CommandPalette() {
  const { user } = useAuth()
  const router = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // The last search's results, and what was searched for.
  const [found, setFound] = useState<{ query: string; hits: AdminHit[] }>({ query: '', hits: [] })
  const [active, setActive] = useState(0)
  const wanted = query.trim().length >= 2 ? query.trim() : ''
  const hits = useMemo(() => (wanted && found.query === wanted ? found.hits : []), [wanted, found])
  const searching = Boolean(wanted) && found.query !== wanted
  const listID = useId()
  const role = (user as { role?: string } | null)?.role
  const enabled = Boolean(user) && role !== 'ai'

  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((value) => {
          if (value) reset()
          return !value
        })
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(openEvent, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(openEvent, onOpen)
    }
  }, [enabled])

  // The browser closes the dialog itself on Escape; keep the state in step.
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    const onClose = () => {
      setQuery('')
      setActive(0)
      setOpen(false)
    }
    element.addEventListener('close', onClose)
    return () => element.removeEventListener('close', onClose)
  }, [enabled])
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      element.showModal()
      input.current?.focus()
    } else if (!open && element.open) element.close()
  }, [open])

  // Content search, after a short pause in typing.
  useEffect(() => {
    if (!open || !wanted) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      const locale = new URLSearchParams(window.location.search).get('locale')
      const params = new URLSearchParams({ q: wanted, ...(locale ? { locale } : {}) })
      fetch(`/api/admin-search?${params}`, { signal: controller.signal, cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .catch(() => ({ results: [] }))
        .then((value: { results: AdminHit[] }) => {
          if (controller.signal.aborted) return
          setFound({ query: wanted, hits: value.results })
          setActive(0)
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [open, wanted])

  const commands = useMemo(() => paletteCommands(user as { role?: string } | null), [user])
  const items: Item[] = useMemo(
    () => [
      ...matchCommands(commands, query).slice(0, query ? 8 : 40),
      ...hits.map((hit, i) => ({
        id: `hit-${i}`,
        group: 'Content',
        label: hit.title,
        detail: `${hit.kind}${hit.snippet ? ` · ${hit.snippet}` : ''}`,
        href: hit.href,
      })),
    ],
    [commands, query, hits],
  )
  const current = Math.max(0, Math.min(active, items.length - 1))
  useEffect(() => {
    document.getElementById(`${listID}-${current}`)?.scrollIntoView({ block: 'nearest' })
  }, [current, listID])

  function reset() {
    setQuery('')
    setActive(0)
  }
  const close = () => {
    reset()
    setOpen(false)
  }
  const go = (item: Item | undefined) => {
    if (!item) return
    close()
    if (item.newTab) window.open(item.href, '_blank', 'noopener')
    else if (item.href.startsWith('/admin')) router.push(item.href)
    else window.location.assign(item.href)
  }
  if (!enabled) return null

  const groups = [...new Set(items.map((item) => item.group))]
  const status = searching
    ? 'Searching…'
    : query.trim().length >= 2
      ? `${items.length} result${items.length === 1 ? '' : 's'}`
      : ''
  return (
    <dialog
      ref={dialog}
      className="dos-palette"
      aria-label="Search and go to"
      onClick={(event) => {
        if (event.target === dialog.current) close()
      }}
    >
      <div className="dos-palette__box">
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listID}
          aria-autocomplete="list"
          aria-activedescendant={items.length ? `${listID}-${current}` : undefined}
          aria-label="Search and go to"
          placeholder="Search content, or go to a screen…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive(Math.min(items.length - 1, current + 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive(Math.max(0, current - 1))
            } else if (event.key === 'Escape') {
              event.preventDefault()
              close()
            } else if (event.key === 'Enter') {
              event.preventDefault()
              go(items[current])
            }
          }}
        />
        <div id={listID} role="listbox" aria-label="Results" className="dos-palette__list">
          {groups.map((group) => (
            <div key={group} role="group" aria-label={group}>
              <div className="dos-palette__group" aria-hidden="true">
                {group}
              </div>
              {items.map((item, index) =>
                item.group === group ? (
                  <div
                    key={item.id}
                    id={`${listID}-${index}`}
                    role="option"
                    aria-selected={index === current}
                    className="dos-palette__option"
                    onMouseMove={() => setActive(index)}
                    onClick={() => go(item)}
                  >
                    <span>{item.label}</span>
                    {item.detail && <small>{item.detail}</small>}
                  </div>
                ) : null,
              )}
            </div>
          ))}
          {!items.length && !searching && (
            <p className="dos-palette__empty">Nothing matches “{query.trim()}”.</p>
          )}
        </div>
        <p className="dos-palette__status" role="status">
          {status}
        </p>
        <p className="dos-palette__hint" aria-hidden="true">
          ↑↓ to choose · Enter to open · Esc to close
        </p>
      </div>
    </dialog>
  )
}
