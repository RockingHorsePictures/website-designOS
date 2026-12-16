'use client'
import { createUsePuck } from '@puckeditor/core'
import type { ReactNode } from 'react'

const usePuck = createUsePuck()

// The composer's one header bar, in place of Puck's own: where you are and how the page stands on
// the site (children), then the panel toggles, undo and redo, and Save (actions). Notices such as
// "unsaved changes found" sit directly beneath it.
export function ComposerHeader({
  children,
  actions,
  notices,
}: {
  children: ReactNode
  actions: ReactNode
  notices?: ReactNode
}) {
  const dispatch = usePuck((s) => s.dispatch)
  const left = usePuck((s) => s.appState.ui.leftSideBarVisible)
  const right = usePuck((s) => s.appState.ui.rightSideBarVisible)
  const hasPast = usePuck((s) => s.history.hasPast)
  const hasFuture = usePuck((s) => s.history.hasFuture)
  const back = usePuck((s) => s.history.back)
  const forward = usePuck((s) => s.history.forward)
  // As in Puck: on a narrow screen, one panel at a time.
  const toggle = (side: 'left' | 'right') => {
    const wide = window.matchMedia('(min-width: 638px)').matches
    dispatch({
      type: 'setUi',
      ui:
        side === 'left'
          ? { leftSideBarVisible: !left, ...(wide ? {} : { rightSideBarVisible: false }) }
          : { rightSideBarVisible: !right, ...(wide ? {} : { leftSideBarVisible: false }) },
    })
  }
  return (
    <>
      <header className="composer-bar">
        <div className="composer-bar-main">{children}</div>
        <div className="composer-bar-tools">
          <button
            type="button"
            className="composer-icon composer-panel-toggle"
            aria-pressed={left}
            title="Sections and outline panel"
            aria-label="Sections and outline panel"
            onClick={() => toggle('left')}
          >
            <Icon d="M9 3v18" />
          </button>
          <button
            type="button"
            className="composer-icon composer-panel-toggle"
            aria-pressed={right}
            title="Settings panel"
            aria-label="Settings panel"
            onClick={() => toggle('right')}
          >
            <Icon d="M15 3v18" />
          </button>
          <span className="composer-bar-divider composer-panel-toggle" aria-hidden="true" />
          <button
            type="button"
            className="composer-icon"
            disabled={!hasPast}
            title="Undo (Ctrl/⌘ + Z)"
            aria-label="Undo"
            onClick={() => back()}
          >
            <Icon d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" frame={false} />
          </button>
          <button
            type="button"
            className="composer-icon"
            disabled={!hasFuture}
            title="Redo (Ctrl/⌘ + Shift + Z)"
            aria-label="Redo"
            onClick={() => forward()}
          >
            <Icon d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" frame={false} />
          </button>
          {actions}
        </div>
      </header>
      {notices}
    </>
  )
}

function Icon({ d, frame = true }: { d: string; frame?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {frame && <rect x="3" y="3" width="18" height="18" rx="2" />}
      <path d={d} />
    </svg>
  )
}
