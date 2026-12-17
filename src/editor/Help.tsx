'use client'
import { useAuth, useNav } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { helpFor, tourSteps } from '../lib/help'

// Help for the screen you're on (src/lib/help.ts), and the first sign-in tour. The Help buttons
// (header, and the side menu on phones) open one panel; the tour starts once on Overview after a
// person's first sign-in, can be skipped, and is replayed from Help.
type Person = { role?: string | null; tourCompletedAt?: string | null }
const openHelp = () => window.dispatchEvent(new Event('dos:help'))
const startTour = () => window.dispatchEvent(new Event('dos:tour'))
// Remembered for this tab, so moving around the admin doesn't restart it before the user reloads.
const doneKey = 'dos-tour-done'

export function HelpProvider({ children }: { children?: ReactNode }) {
  return (
    <>
      {children}
      <HelpPanel />
      <Tour />
    </>
  )
}

function QuestionMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="12" cy="17" r="1.1" fill="currentColor" />
    </svg>
  )
}

// In the header on wider screens.
export function HeaderHelpButton() {
  const { user } = useAuth()
  if (!user || (user as Person).role === 'ai') return null
  return (
    <button
      type="button"
      className="dos-help__button"
      aria-label="Help"
      title="Help"
      onClick={openHelp}
    >
      <QuestionMark />
    </button>
  )
}

// In the side menu, where phones find it.
export function MenuHelpButton() {
  const { user } = useAuth()
  const { setNavOpen } = useNav()
  if (!user || (user as Person).role === 'ai') return null
  return (
    <button
      type="button"
      className="dos-help__menu"
      onClick={() => {
        if (window.matchMedia('(max-width: 768px)').matches) setNavOpen(false)
        openHelp()
      }}
    >
      <QuestionMark /> Help for this screen
    </button>
  )
}

function HelpPanel() {
  const pathname = usePathname() || '/admin'
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener('dos:help', show)
    return () => window.removeEventListener('dos:help', show)
  }, [])
  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setOpen(false)
        return
      }
      const target = event.target as Element
      if (
        !panel.current?.contains(target) &&
        !target.closest?.('.dos-help__button, .dos-help__menu')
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
  if (!open) return null
  const help = helpFor(pathname)
  return (
    <div
      ref={panel}
      className="dos-help__panel"
      role="dialog"
      aria-labelledby="dos-help-title"
      tabIndex={-1}
    >
      <h2 id="dos-help-title">Help: {help.title}</h2>
      <ul>
        {help.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <p className="dos-help__hint">
        Press <kbd>Ctrl</kbd> <kbd>K</kbd> (<kbd>⌘</kbd> <kbd>K</kbd> on a Mac) to find anything.
      </p>
      <div className="dos-help__actions">
        <button
          type="button"
          className="dos-button"
          onClick={() => {
            setOpen(false)
            startTour()
          }}
        >
          Take the tour
        </button>
        <button type="button" className="dos-link-button" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </div>
  )
}

// The first visible element for a step, if any (phones keep some in the closed menu).
function visibleTarget(selector?: string) {
  if (!selector) return null
  for (const element of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
    const rect = element.getBoundingClientRect()
    if (rect.width && rect.height && getComputedStyle(element).visibility !== 'hidden')
      return element
  }
  return null
}

function Tour() {
  const { user } = useAuth()
  const person = user as Person | null
  const pathname = usePathname()
  const [step, setStep] = useState<number | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const spot = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const role = person?.role
  const steps = useMemo(() => tourSteps({ role }), [role])

  // Replay from Help.
  useEffect(() => {
    const start = () => setStep(0)
    window.addEventListener('dos:tour', start)
    return () => window.removeEventListener('dos:tour', start)
  }, [])
  // Once, on Overview, for someone who has never finished or skipped it.
  useEffect(() => {
    if (!person || person.role === 'ai' || person.tourCompletedAt) return
    if (pathname !== '/admin' || sessionStorage.getItem(doneKey)) return
    const timer = setTimeout(() => setStep((current) => current ?? 0), 400)
    return () => clearTimeout(timer)
  }, [person, pathname])

  const finish = useCallback(() => {
    setStep(null)
    sessionStorage.setItem(doneKey, '1')
    void fetch('/api/tour', { method: 'POST' }).catch(() => null)
  }, [])

  // Places the highlight over this step's target, and the card beside it.
  useLayoutEffect(() => {
    if (step === null) return
    const selector = steps[step]?.target
    let target = visibleTarget(selector)
    target?.scrollIntoView({ block: 'nearest' })
    const place = () => {
      const box = card.current
      const light = spot.current
      if (!box || !light) return
      const rect = target?.getBoundingClientRect()
      if (!rect) {
        light.dataset.shown = 'false'
        light.removeAttribute('style')
        box.style.top = ''
        box.style.left = ''
        box.dataset.placed = 'centre'
        return
      }
      const pad = 6
      light.dataset.shown = 'true'
      Object.assign(light.style, {
        top: `${rect.top - pad}px`,
        left: `${rect.left - pad}px`,
        width: `${rect.width + pad * 2}px`,
        height: `${rect.height + pad * 2}px`,
      })
      const height = box.offsetHeight
      const width = box.offsetWidth
      const below = rect.bottom + 14
      const top =
        below + height < window.innerHeight - 8
          ? below
          : Math.max(
              8,
              rect.top - height - 14 < 8 ? window.innerHeight - height - 8 : rect.top - height - 14,
            )
      const left = Math.min(
        Math.max(8, rect.left + rect.width / 2 - width / 2),
        window.innerWidth - width - 8,
      )
      box.dataset.placed = 'target'
      box.style.top = `${top}px`
      box.style.left = `${left}px`
    }
    place()
    heading.current?.focus()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    // The part a step explains may still be loading: highlight it once it appears.
    const waiting =
      selector && !target
        ? new MutationObserver(() => {
            target = visibleTarget(selector)
            if (!target) return
            waiting?.disconnect()
            target.scrollIntoView({ block: 'nearest' })
            place()
          })
        : null
    waiting?.observe(document.body, { childList: true, subtree: true })
    const giveUp = waiting ? setTimeout(() => waiting.disconnect(), 5000) : undefined
    return () => {
      waiting?.disconnect()
      clearTimeout(giveUp)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [step, steps])
  useEffect(() => {
    if (step === null) return
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [step, finish])

  if (step === null || !steps[step]) return null
  const current = steps[step]
  const last = step === steps.length - 1
  return (
    <div className="dos-tour">
      <div ref={spot} className="dos-tour__spot" data-shown="false" aria-hidden="true" />
      <div
        ref={card}
        className="dos-tour__card"
        role="dialog"
        aria-labelledby="dos-tour-title"
        aria-describedby="dos-tour-text"
        data-placed="centre"
      >
        <p className="dos-tour__count">
          Step {step + 1} of {steps.length}
        </p>
        <h2 id="dos-tour-title" ref={heading} tabIndex={-1}>
          {current.title}
        </h2>
        <p id="dos-tour-text">{current.text}</p>
        <div className="dos-tour__actions">
          {!last && (
            <button type="button" className="dos-link-button" onClick={finish}>
              Skip tour
            </button>
          )}
          <span className="dos-tour__nav">
            {step > 0 && (
              <button type="button" className="dos-button" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            <button
              type="button"
              className="dos-button dos-button--primary"
              onClick={() => (last ? finish() : setStep(step + 1))}
            >
              {last ? 'Done' : 'Next'}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}
