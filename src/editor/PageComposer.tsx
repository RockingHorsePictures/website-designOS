'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Puck, type Data } from '@puckeditor/core'
import '@puckeditor/core/puck.css'
import { createPuckConfig, type EditorData } from './registry/config'
import { previewWidths } from '../design-system/tokens'
import { blockCompositionSchema, compositionSchema, type Composition } from './registry/schema'
import { diagnoseComposition } from './registry/diagnose'
import {
  backupKey,
  clearBackup,
  readBackup,
  sameComposition,
  writeBackup,
  type Backup,
} from './composer-backup'
import { defaultLocale, isBehind, localeLabel } from '../lib/locales'
import { previewHref, useRecordState } from './record-state'
import type { Theme } from '../payload-types'
import type { MediaSummary } from '../components/sections'
import { MediaLibraryProvider } from './MediaPicker'
import { SectionDrawerItem } from './SectionThumbnail'
import { ComposerHeader } from './ComposerHeader'
import { describeIssues, labelsFrom } from './registry/issues'
import {
  LockFields,
  LockOverlay,
  LockProvider,
  LockSync,
  lockHolder,
  withSectionLocks,
  type SectionLock,
  type SectionLocks,
} from './composer-locks'

// Small device glyphs for the viewport switcher (its buttons are icon-sized).
function DeviceIcon({ name }: { name: string }) {
  const size =
    name === 'mobile' ? [7, 3, 10, 18] : name === 'tablet' ? [5, 3, 14, 18] : [2, 4, 20, 13]
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <rect x={size[0]} y={size[1]} width={size[2]} height={size[3]} rx="2" />
      {name === 'desktop' && <path d="M8 21h8M12 17v4" />}
    </svg>
  )
}
// Built once: Puck re-runs its canvas sizing whenever this prop changes, and that resets the first
// undo step, so a new array on every render made the first edit impossible to undo.
// The status line before anything has happened (hidden on phones, where space is short).
const idleHint = 'Saved edits go to Preview, then Live.'
const viewports = previewWidths.map((v) => ({
  width: v.width,
  height: 'auto' as const,
  label: v.label,
  icon: <DeviceIcon name={v.name} />,
}))

export function PageComposer({
  id,
  collection = 'pages',
  locale = defaultLocale,
  languages = [defaultLocale],
  languageEdits,
  title,
  initial,
  updatedAt,
  data,
  theme,
  locks: initialLocks = {},
  allLocked = null,
  canLock = false,
  canUnlock = false,
}: {
  id: number
  collection?: 'pages' | 'blocks'
  locale?: string
  languages?: string[]
  // When each language last changed, to mark translations behind the main language.
  languageEdits?: Partial<Record<string, string>> | null
  title: string
  initial: Composition
  updatedAt: string
  data: EditorData
  theme: Theme
  locks?: SectionLocks
  allLocked?: SectionLock | null
  canLock?: boolean
  canUnlock?: boolean
}) {
  // Locked sections (src/editor/composer-locks.tsx); read through a ref so the config stays put.
  const [locks, setLocks] = useState(initialLocks)
  // A holder Puck's permission checks read from, outside React's render.
  const [lockStore] = useState(() => lockHolder(initialLocks))
  // Images chosen or uploaded in this session join those the page already uses, so the canvas can
  // show them at once (src/editor/MediaPicker.tsx).
  const [chosenMedia, setChosenMedia] = useState<MediaSummary[]>([])
  const library = useMemo(
    () => ({
      known: Object.fromEntries([...data.media, ...chosenMedia].map((m) => [m.id, m])),
      remember: (media: MediaSummary) =>
        setChosenMedia((current) => [...current.filter((m) => m.id !== media.id), media]),
    }),
    [data.media, chosenMedia],
  )
  const config = useMemo(
    () =>
      withSectionLocks(
        createPuckConfig({ ...data, media: Object.values(library.known) }, theme),
        lockStore,
        Boolean(allLocked),
      ),
    [data, library, theme, lockStore, allLocked],
  )
  const [version, setVersion] = useState(updatedAt)
  const [edits, setEdits] = useState(languageEdits)
  // Where this page is in Preview and on Live; reusable blocks have no address of their own.
  const site = useRecordState(collection === 'blocks' ? undefined : collection, id, locale, version)
  const currentData = useRef<Data>(initial as Data)
  // What Puck starts from; a new generation remounts it (restoring a backup, loading theirs).
  const [start, setStart] = useState<{ data: Data; generation: number }>({
    data: initial as Data,
    generation: 0,
  })
  const saved = useRef<unknown>(initial)
  const key = backupKey(collection, id, locale)
  const [found, setFound] = useState<Backup | null>(null)
  const [conflict, setConflict] = useState<{ updatedAt: string; composition: unknown } | null>(null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState<{ tone: 'info' | 'ok' | 'error'; text: string }>({
    tone: 'info',
    text: idleHint,
  })
  const back = `/admin/collections/${collection}/${id}${locale !== defaultLocale ? `?locale=${locale}` : ''}`
  const load = useCallback((next: unknown, base: string, changed: boolean) => {
    currentData.current = next as Data
    setStart((s) => ({ data: next as Data, generation: s.generation + 1 }))
    setVersion(base)
    setDirty(changed)
  }, [])
  // Unsaved changes from an earlier visit in this browser.
  useEffect(() => {
    const backup = readBackup(key)
    if (backup && !sameComposition(backup.composition, initial))
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount.
      setFound(backup)
    else if (backup) clearBackup(key)
  }, [key, initial])
  const save = useCallback(
    // True once saved, so Preview page can wait for it.
    async (base?: string): Promise<boolean> => {
      if (busy) return false
      const schema = collection === 'blocks' ? blockCompositionSchema : compositionSchema
      const valid = schema.safeParse(currentData.current)
      if (!valid.success) {
        setStatus({
          tone: 'error',
          text: `Not saved. ${describeIssues(
            valid.error.issues,
            currentData.current,
            labelsFrom(config.components as never),
          )}`,
        })
        return false
      }
      setBusy(true)
      setStatus({ tone: 'info', text: 'Saving draft…' })
      try {
        const res = await fetch(`/api/composition/${id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            composition: valid.data,
            updatedAt: base ?? version,
            collection,
            locale,
          }),
        })
        const result = await res.json()
        if (res.status === 409 && result.conflict) {
          setConflict(result.conflict)
          setStatus({ tone: 'error', text: 'Not saved: someone else saved a newer version.' })
          return false
        }
        if (!res.ok) throw new Error(result.error || 'Could not save draft.')
        setVersion(result.updatedAt)
        if (result.languageEdits) setEdits(result.languageEdits)
        saved.current = valid.data
        setConflict(null)
        setFound(null)
        clearBackup(key)
        setDirty(false)
        setStatus({ tone: 'ok', text: 'Saved.' })
        return true
      } catch (e) {
        setStatus({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save.' })
        return false
      } finally {
        setBusy(false)
      }
    },
    [busy, collection, config.components, id, key, locale, version],
  )
  // Preview page: this page's saved draft as visitors would see it, in a tab of its own that later
  // clicks reuse. Unsaved changes are saved first; the tab opens at once so browsers allow it.
  const previewPage = async () => {
    const tab = window.open('', `designos-preview-${id}`)
    if (dirty && !(await save())) {
      tab?.close()
      return
    }
    if (!tab) {
      setStatus({
        tone: 'error',
        text: 'Your browser blocked the preview tab. Allow pop-ups for this site and try again.',
      })
      return
    }
    tab.opener = null
    tab.location.href = `/api/preview?${new URLSearchParams({
      collection: 'pages',
      id: String(id),
      ...(locale !== defaultLocale ? { locale } : {}),
    })}`
  }
  const protection = `/api/protection?${new URLSearchParams({ collection, id: String(id), locale })}`
  const changeLock = useCallback(
    async (section: string, lock: boolean) => {
      setBusy(true)
      try {
        const res = await fetch(protection, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            field: `section:${section}`,
            state: lock ? 'locked' : 'default',
            updatedAt: version,
          }),
        })
        const result = await res.json()
        if (!res.ok) throw new Error(result.error || 'Could not change the lock.')
        setVersion(result.updatedAt)
        const info = await (await fetch(protection)).json()
        const next: SectionLocks = Object.fromEntries(
          (info.sections as { name: string; state: string; by?: string; at?: string }[])
            .filter((item) => item.state === 'locked')
            .map((item) => [item.name.slice('section:'.length), { by: item.by, at: item.at }]),
        )
        lockStore.set(next)
        setLocks(next)
        setStatus({
          tone: 'ok',
          text: lock ? 'Section locked.' : 'Section unlocked.',
        })
      } catch (e) {
        setStatus({ tone: 'error', text: e instanceof Error ? e.message : 'Could not change.' })
      } finally {
        setBusy(false)
      }
    },
    [protection, version, lockStore],
  )
  const askUnlock = useCallback(
    async (section: string) => {
      const res = await fetch(protection, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: `section:${section}` }),
      })
      const result = await res.json().catch(() => ({}))
      setStatus(
        res.ok
          ? { tone: 'ok', text: 'Asked. Administrators see your request in Locked content.' }
          : { tone: 'error', text: result.error || 'Could not ask.' },
      )
    },
    [protection],
  )
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault()
    }
    window.addEventListener('keydown', keys)
    window.addEventListener('beforeunload', leave)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('beforeunload', leave)
    }
  }, [dirty, save])
  const barItems = (
    <>
      <a className="composer-back" href={back}>
        <span aria-hidden="true">←</span>{' '}
        {collection === 'blocks' ? 'Block settings' : 'Page settings'}
      </a>
      <h1 className="composer-heading">
        <span className="visually-hidden">
          {collection === 'blocks' ? 'Reusable block composer: ' : 'Page composer: '}
        </span>
        <span className="composer-title">{title}</span>
      </h1>
      {languages.length > 1 && (
        <nav className="composer-languages" aria-label="Edit language">
          {languages.map((code) => {
            const behind = isBehind(edits, code)
            return (
              <a
                key={code}
                href={`/editor/${id}?${new URLSearchParams({ ...(collection === 'blocks' ? { collection } : {}), locale: code })}`}
                aria-current={code === locale ? 'true' : undefined}
                className={behind ? 'is-behind' : undefined}
                title={
                  behind
                    ? `${localeLabel(code)}: behind ${localeLabel(defaultLocale)}, which changed after this translation was last saved`
                    : localeLabel(code)
                }
              >
                {code.toUpperCase()}
                {behind && (
                  <>
                    <span className="composer-behind-dot" aria-hidden="true" />
                    <span className="visually-hidden"> (behind {localeLabel(defaultLocale)})</span>
                  </>
                )}
              </a>
            )
          })}
        </nav>
      )}
      {isBehind(edits, locale) && (
        <span
          className="composer-behind"
          title={`${localeLabel(defaultLocale)} changed after this translation was last saved.`}
        >
          Behind {localeLabel(defaultLocale)}
        </span>
      )}
      {site && (
        <nav className="composer-site" aria-label="This page on the site">
          {site.preview ? (
            <a href={previewHref(site.preview)} target="_blank" rel="noreferrer">
              Open in Preview ↗
            </a>
          ) : (
            <span>Not in Preview yet</span>
          )}
          {site.live ? (
            <a href={site.live} target="_blank" rel="noreferrer">
              Open on Live ↗
            </a>
          ) : (
            <span>Not on Live yet</span>
          )}
        </nav>
      )}
      <span
        role="status"
        data-testid="composer-status"
        className={`composer-status tone-${dirty && status.tone !== 'error' ? 'dirty' : status.tone}${!dirty && status.text === idleHint ? ' is-idle' : ''}`}
      >
        {dirty && status.tone !== 'error' ? 'Unsaved changes' : status.text}
      </span>
    </>
  )
  const notices = (
    <>
      {found && (
        <div className="composer-notice" role="alert" aria-label="Unsaved changes found">
          <p>
            This browser kept changes you didn&rsquo;t save, from{' '}
            {new Date(found.at).toLocaleString()}.
          </p>
          <button
            type="button"
            className="composer-save"
            onClick={() => {
              // Saved against the version they were made on, so newer work is never replaced
              // without asking.
              load(found.composition, found.base, true)
              setFound(null)
              setStatus({
                tone: 'info',
                text: 'Restored your unsaved changes. Save to keep them.',
              })
            }}
          >
            Restore my changes
          </button>
          <button
            type="button"
            className="composer-plain"
            onClick={() => {
              clearBackup(key)
              setFound(null)
            }}
          >
            Discard them
          </button>
        </div>
      )}
      {conflict && (
        <div className="composer-notice" role="alert" aria-label="Someone else saved this">
          <p>
            Someone saved this {collection === 'blocks' ? 'block' : 'page'} in another window or
            browser after you opened it. Your changes are kept here and in this browser&rsquo;s
            backup until you choose.
          </p>
          <button
            type="button"
            className="composer-save"
            disabled={busy}
            onClick={() => void save(conflict.updatedAt)}
          >
            Keep mine (replace theirs)
          </button>
          <button
            type="button"
            className="composer-plain"
            disabled={busy}
            onClick={() => {
              const theirs = diagnoseComposition(conflict.composition, collection)
              // A newer version that needs repair opens the repair screen instead.
              if (theirs.state === 'invalid') {
                clearBackup(key)
                window.location.reload()
                return
              }
              const next =
                theirs.state === 'valid' ? theirs.composition : { root: { props: {} }, content: [] }
              load(next, conflict.updatedAt, false)
              saved.current = next
              clearBackup(key)
              setConflict(null)
              setStatus({
                tone: 'info',
                text: 'Loaded their version. Your changes were discarded.',
              })
            }}
          >
            Load theirs (discard mine)
          </button>
        </div>
      )}
    </>
  )
  return (
    <MediaLibraryProvider value={library}>
      <LockProvider
        value={{
          locks,
          allLocked,
          canLock,
          canUnlock,
          unsaved: dirty,
          busy,
          change: (section, lock) => void changeLock(section, lock),
          ask: (section) => void askUnlock(section),
        }}
      >
        <div className="dos-composer">
          <Puck
            key={start.generation}
            config={config}
            data={start.data}
            onChange={(next) => {
              currentData.current = next
              if (sameComposition(next, saved.current)) return
              writeBackup(key, next, version)
              setDirty(true)
            }}
            viewports={viewports}
            overrides={{
              puck: LockSync,
              fields: LockFields,
              componentOverlay: LockOverlay,
              drawerItem: ({ name }) => <SectionDrawerItem name={name} />,
              header: ({ actions }) => (
                <ComposerHeader actions={actions} notices={notices}>
                  {barItems}
                </ComposerHeader>
              ),
              headerActions: () => (
                <>
                  {collection === 'pages' && (
                    <button
                      type="button"
                      className="composer-plain composer-preview"
                      disabled={busy}
                      onClick={() => void previewPage()}
                      title="Save, then open this page as visitors will see it, in a new tab"
                    >
                      Preview page
                    </button>
                  )}
                  <button
                    type="button"
                    className="composer-save"
                    disabled={busy}
                    onClick={() => void save()}
                    title="Save (Ctrl/⌘ + S)"
                  >
                    {busy ? 'Saving…' : 'Save'}
                  </button>
                </>
              ),
            }}
            dictionary={{ 'header-publish': 'Save' }}
            permissions={
              allLocked
                ? { edit: false, delete: false, drag: false, duplicate: false, insert: false }
                : undefined
            }
          />
        </div>
      </LockProvider>
    </MediaLibraryProvider>
  )
}
