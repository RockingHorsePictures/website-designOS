'use client'
import { createContext, isValidElement, useContext, useEffect, type ReactNode } from 'react'
import {
  createUsePuck,
  useGetPuck,
  type ComponentData,
  type Config,
  type Permissions,
} from '@puckeditor/core'

const usePuck = createUsePuck()

// Section locks in the page composer. The server refuses any save that changes or removes a
// locked section (src/cms/protection.ts); here a locked section is read-only: its settings can't
// be edited and it can't be duplicated or deleted, though it can move. Columns holding a locked
// section can't be deleted either. Locks are changed through the approvals API, on the saved page.
export type SectionLock = { by?: string; at?: string }
export type SectionLocks = Record<string, SectionLock>

type LockControls = {
  locks: SectionLocks
  // The whole page's sections are locked as one field (Approvals & locks → Composition).
  allLocked: SectionLock | null
  canLock: boolean
  canUnlock: boolean
  // Locks apply to the saved page, so they wait until the composer has nothing unsaved.
  unsaved: boolean
  busy: boolean
  change: (id: string, lock: boolean) => void
  ask: (id: string) => void
}
const Controls = createContext<LockControls | null>(null)
export const LockProvider = Controls.Provider

// The current locks, for Puck's permission checks, which run outside React's render.
export function lockHolder(initial: SectionLocks) {
  const holder = {
    current: initial,
    set(next: SectionLocks) {
      holder.current = next
    },
  }
  return holder
}

// A locked section can still be moved (its settings and contents are what the lock keeps), so
// it stays selectable and isn't announced as disabled.
const frozen: Partial<Permissions> = {
  edit: false,
  delete: false,
  duplicate: false,
  insert: false,
}
const idOf = (item: { props?: { id?: unknown } } | null | undefined) =>
  typeof item?.props?.id === 'string' ? item.props.id : ''
const slots = ['first', 'second', 'third'] as const
const holdsLocked = (item: ComponentData, locks: SectionLocks) =>
  slots.some((slot) => {
    const inner = (item.props as Record<string, unknown>)[slot]
    return Array.isArray(inner) && inner.some((child) => idOf(child) in locks)
  })

// Each section's permissions follow the current locks (read from the ref, so a change only needs
// refreshPermissions, not a new config).
// Puck's inline text editing reads read-only from the section's data, not its permissions, so a
// locked section (and anything inside locked Columns, through this context) is drawn with plain
// text instead of Puck's editable element. The element carries the text as its `value`.
const InsideLocked = createContext(false)
type RenderFn = (props: Record<string, unknown>) => ReactNode
const plainText = (props: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(props).map(([key, value]) => [
      key,
      isValidElement<{ value?: unknown; propPath?: unknown }>(value) &&
      typeof value.props.propPath === 'string'
        ? typeof value.props.value === 'string'
          ? value.props.value
          : ''
        : value,
    ]),
  )
function LockedRender({
  render,
  props,
  locked,
}: {
  render: RenderFn
  props: Record<string, unknown>
  locked: boolean
}) {
  const inherited = useContext(InsideLocked)
  if (!locked && !inherited) return <>{render(props)}</>
  return <InsideLocked.Provider value>{render(plainText(props))}</InsideLocked.Provider>
}

export function withSectionLocks<C extends Config>(
  config: C,
  locks: { readonly current: SectionLocks },
  allLocked = false,
): C {
  const components = Object.fromEntries(
    Object.entries(config.components).map(([type, component]) => [
      type,
      {
        ...component,
        render: (props: Record<string, unknown>) => (
          <LockedRender
            render={component.render as RenderFn}
            props={props}
            locked={allLocked || String(props.id) in locks.current}
          />
        ),
        resolvePermissions: (
          item: ComponentData,
          {
            permissions,
            parent,
          }: { permissions: Partial<Permissions>; parent: ComponentData | null },
        ) => {
          const current = locks.current
          // Inside locked Columns, a section is part of them, so it stays where it is too.
          if (idOf(parent) in current) return { ...permissions, ...frozen, drag: false }
          if (idOf(item) in current) return { ...permissions, ...frozen }
          if (holdsLocked(item, current)) return { ...permissions, delete: false }
          return permissions
        },
      },
    ]),
  )
  return { ...config, components } as C
}

const when = (lock: SectionLock) =>
  `${lock.by ? ` by ${lock.by}` : ''}${lock.at ? ` on ${new Date(lock.at).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''}`

// Above the selected section's settings: whether it is locked, and the control to change that.
export function LockFields({ children }: { children: ReactNode }) {
  const controls = useContext(Controls)
  const selected = usePuck((state) => state.selectedItem)
  const parent = usePuck((state) =>
    state.selectedItem ? state.getParentById(idOf(state.selectedItem)) : undefined,
  )
  if (!controls || !selected) return <>{children}</>
  const id = idOf(selected)
  const { locks, allLocked, canLock, canUnlock, unsaved, busy } = controls
  const lock = locks[id]
  const inLocked = !lock && parent && idOf(parent) in locks
  let notice: ReactNode = null
  if (allLocked)
    notice = (
      <p>
        All of this page&rsquo;s sections are locked{when(allLocked)}. Unlock{' '}
        <strong>Composition</strong> in the page&rsquo;s Approvals &amp; locks to change them.
      </p>
    )
  else if (inLocked)
    notice = <p>This section is inside locked Columns, so it is locked with them.</p>
  else if (lock)
    notice = (
      <>
        <p>
          <strong>Locked{when(lock)}.</strong> Nobody, people or AI, can change or remove this
          section until it is unlocked.
        </p>
        {canUnlock ? (
          <button
            type="button"
            className="composer-plain"
            disabled={busy || unsaved}
            onClick={() => controls.change(id, false)}
          >
            Unlock this section
          </button>
        ) : canLock ? (
          <button
            type="button"
            className="composer-plain"
            disabled={busy}
            onClick={() => controls.ask(id)}
          >
            Ask to unlock
          </button>
        ) : null}
      </>
    )
  else if (canLock)
    notice = (
      <button
        type="button"
        className="composer-plain"
        disabled={busy || unsaved}
        onClick={() => controls.change(id, true)}
      >
        Lock this section
      </button>
    )
  return (
    <>
      {notice && (
        <div
          className={`composer-lock${lock || inLocked || allLocked ? ' is-locked' : ''}`}
          role="group"
          aria-label="Section lock"
        >
          {notice}
          {unsaved && !allLocked && !inLocked && (lock ? canUnlock : canLock) && (
            <p className="composer-lock-hint">Save your changes first.</p>
          )}
        </div>
      )}
      {children}
    </>
  )
}

// On the canvas: a locked section says so when pointed at or selected.
export function LockOverlay({
  children,
  componentId,
}: {
  children: ReactNode
  componentId: string
}) {
  const controls = useContext(Controls)
  const locked = Boolean(controls?.allLocked) || Boolean(controls && componentId in controls.locks)
  return (
    <>
      {children}
      {locked && (
        <span className="composer-lock-badge" aria-hidden="true">
          🔒 Locked
        </span>
      )}
    </>
  )
}

// Around the whole composer: re-reads every section's permissions when the locks change.
export function LockSync({ children }: { children: ReactNode }) {
  const controls = useContext(Controls)
  // Read without subscribing: only a change of locks re-checks permissions.
  const getPuck = useGetPuck()
  const locks = controls?.locks
  useEffect(() => {
    getPuck().refreshPermissions()
  }, [locks, getPuck])
  return <>{children}</>
}
