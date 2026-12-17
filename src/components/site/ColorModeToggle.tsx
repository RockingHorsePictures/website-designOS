'use client'
import { useSyncExternalStore } from 'react'
import { useText } from './InterfaceText'

// The light/dark switch, for sites whose Theme offers dark colours (Theme → Colour modes). The
// device's setting applies until a visitor chooses; the choice is kept in this browser and applied
// before the page paints (public/designos/color-mode.js). Bespoke headers render it where their
// design wants it; style it through `.color-mode-toggle` and `[aria-pressed]`.
const storageKey = 'designos-color-mode'
const changed = 'designos:color-mode'
const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)')

function subscribe(update: () => void) {
  const media = prefersDark()
  media.addEventListener('change', update)
  window.addEventListener(changed, update)
  return () => {
    media.removeEventListener('change', update)
    window.removeEventListener(changed, update)
  }
}
function currentMode(): 'light' | 'dark' {
  const chosen = document.documentElement.dataset.colorMode
  if (chosen === 'light' || chosen === 'dark') return chosen
  return prefersDark().matches ? 'dark' : 'light'
}

export function ColorModeToggle({ className = 'color-mode-toggle' }: { className?: string }) {
  const t = useText()
  const mode = useSyncExternalStore(subscribe, currentMode, () => null)
  const toggle = () => {
    const next = currentMode() === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.colorMode = next
    try {
      localStorage.setItem(storageKey, next)
    } catch {}
    window.dispatchEvent(new Event(changed))
  }
  return (
    <button
      type="button"
      className={className}
      aria-pressed={mode === 'dark'}
      onClick={toggle}
      // Until hydration the current mode isn't known on the server.
      disabled={mode === null}
    >
      {t('darkMode')}
    </button>
  )
}
