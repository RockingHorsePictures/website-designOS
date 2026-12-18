'use client'
import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useText } from './InterfaceText'

// A menu that folds behind a button on phones (up to 767px, like `phoneQuery`) and is always open
// on larger screens. It is folded from the first paint wherever scripts run (CSS
// `scripting: enabled`), so the page doesn't shift when React loads; without JavaScript
// everything inside is shown, so the links always work. The button reports its state
// (aria-expanded); Escape closes the menu and returns focus to it; following a link closes it.
// Style it through `.responsive-menu`, `__toggle` and `__panel`; `[data-open]` marks it open and
// `[data-ready]` interactive.
const noop = () => () => {}

export function ResponsiveMenu({
  children,
  label,
  className = 'responsive-menu',
}: {
  children: ReactNode
  // The button's text; the translated "Menu" by default.
  label?: string
  className?: string
}) {
  const t = useText()
  const id = useId()
  const pathname = usePathname()
  const toggle = useRef<HTMLButtonElement>(null)
  // Open on the page it was opened on: moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const ready = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
  return (
    <div
      className={className}
      data-ready={ready || undefined}
      data-open={open || undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpenOn(null)
          toggle.current?.focus()
        }
      }}
    >
      <button
        ref={toggle}
        type="button"
        className={`${className}__toggle`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpenOn(open ? null : pathname)}
      >
        {label ?? t('menu')}
      </button>
      <div
        id={id}
        className={`${className}__panel`}
        onClick={(event) => {
          if ((event.target as Element).closest('a[href]')) setOpenOn(null)
        }}
      >
        {children}
      </div>
    </div>
  )
}
