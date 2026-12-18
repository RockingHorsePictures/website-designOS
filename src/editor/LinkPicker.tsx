'use client'
import { createUsePuck } from '@puckeditor/core'
import { useEffect, useId, useRef, useState } from 'react'
import { compositionSections, sectionLabel } from '../cms/section-locks'
import { safeLink, toAnchor, type ContentCollection } from '../lib/urls'
import { docPath } from '../lib/page-paths'

// The composer's link destinations: type one, or choose a page, a record or a section's anchor.
// Anchors are the names editors give sections (AnchorField); `#name` links within a page.
const usePuck = createUsePuck()
type Composition = Parameters<typeof compositionSections>[0]
type Anchor = { name: string; label: string }
const anchorsOf = (composition: Composition | null | undefined): Anchor[] =>
  composition
    ? compositionSections(composition).flatMap((section) => {
        const name = (section.props as { anchor?: unknown } | undefined)?.anchor
        return typeof name === 'string' && name ? [{ name, label: sectionLabel(section) }] : []
      })
    : []

const kinds: { collection: ContentCollection; label: string }[] = [
  { collection: 'pages', label: 'Page' },
  { collection: 'services', label: 'Service' },
  { collection: 'case-studies', label: 'Case study' },
  { collection: 'posts', label: 'Blog post' },
]
type Found = {
  collection: ContentCollection
  id: number
  title: string
  slug: string
  // A nested page's full path (src/lib/page-paths.ts).
  path?: string
}

export function LinkPickerField({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string
  value: string | undefined
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const text = value || ''
  return (
    <div className="dos-link-field">
      <label htmlFor={inputId} className="dos-link-label">
        {label}
      </label>
      <div className="dos-link-row">
        <input
          id={inputId}
          type="text"
          value={text}
          readOnly={readOnly}
          placeholder="/page, #section, https://…"
          onChange={(event) => onChange(event.target.value)}
        />
        {!readOnly && (
          <button type="button" onClick={() => setOpen(true)}>
            Choose…
          </button>
        )}
      </div>
      {text && !safeLink(text) && (
        <p className="dos-link-error" role="alert">
          Use a page path (/about), a section (#team), an https link, mailto: or tel:.
        </p>
      )}
      {open && (
        <LinkDialog
          onClose={() => setOpen(false)}
          onChoose={(href) => {
            onChange(href)
            setOpen(false)
          }}
        />
      )}
    </div>
  )
}

type ChooserProps = { onClose: () => void; onChoose: (href: string) => void }

// In the composer: also offers the sections of the page being edited.
export function LinkDialog(props: ChooserProps) {
  const content = usePuck((s) => s.appState.data.content)
  return <LinkChooser {...props} here={anchorsOf({ root: {}, content } as Composition)} />
}

// Anywhere (the admin too): pages and records by title, and a page's sections.
export function LinkChooser({ onClose, onChoose, here = [] }: ChooserProps & { here?: Anchor[] }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Found[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [page, setPage] = useState<{ found: Found; anchors: Anchor[] } | null>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  // Pages and records by title, newest first; work in progress too, as pages are built together.
  useEffect(() => {
    const controller = new AbortController()
    const words = query.trim()
    const timer = setTimeout(
      () =>
        Promise.all(
          kinds.map(async ({ collection }) => {
            const params = new URLSearchParams({
              depth: '0',
              draft: 'true',
              limit: words ? '8' : '5',
              sort: '-updatedAt',
              'select[title]': 'true',
              'select[slug]': 'true',
              ...(collection === 'pages' ? { 'select[path]': 'true' } : {}),
            })
            if (words) params.set('where[title][like]', words)
            const response = await fetch(`/api/${collection}?${params}`, {
              signal: controller.signal,
            })
            if (!response.ok) throw new Error()
            const result = (await response.json()) as {
              docs: { id: number; title?: string; slug?: string; path?: string }[]
            }
            return result.docs
              .filter((doc) => doc.slug)
              .map((doc) => ({
                collection,
                id: doc.id,
                title: doc.title || doc.slug!,
                slug: doc.slug!,
                path: doc.path,
              }))
          }),
        )
          .then((lists) => {
            setFound(lists.flat())
            setState('ready')
          })
          .catch((error) => {
            if (error?.name !== 'AbortError') setState('error')
          }),
      words ? 250 : 0,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  async function choose(item: Found) {
    const path = docPath(item.collection, item)
    if (item.collection !== 'pages') return onChoose(path)
    // A page: offer its sections' anchors too.
    const response = await fetch(
      `/api/pages/${item.id}?depth=0&draft=true&select[composition]=true`,
    ).catch(() => null)
    const doc = response?.ok
      ? ((await response.json()) as { composition?: Composition })
      : undefined
    const anchors = anchorsOf(doc?.composition)
    if (!anchors.length) return onChoose(path)
    setPage({ found: item, anchors })
  }

  return (
    <dialog ref={ref} className="dos-picker-dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="dos-picker-head">
        <h2 id={titleId}>Choose a link destination</h2>
        <button type="button" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      {page ? (
        <>
          <p className="dos-picker-status">
            Link to the whole of “{page.found.title}”, or to one of its sections.
          </p>
          <ul className="dos-link-list" aria-label={`Places on ${page.found.title}`}>
            <li>
              <button type="button" onClick={() => onChoose(docPath('pages', page.found))}>
                <strong>The whole page</strong>
                <span>{docPath('pages', page.found)}</span>
              </button>
            </li>
            {page.anchors.map((anchor) => (
              <li key={anchor.name}>
                <button
                  type="button"
                  onClick={() => onChoose(`${docPath('pages', page.found)}#${anchor.name}`)}
                >
                  <strong>{anchor.label}</strong>
                  <span>
                    {docPath('pages', page.found)}#{anchor.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="dos-picker-more" onClick={() => setPage(null)}>
            Back
          </button>
        </>
      ) : (
        <>
          {here.length > 0 && (
            <section aria-label="On this page">
              <h3>On this page</h3>
              <ul className="dos-link-list">
                {here.map((anchor) => (
                  <li key={anchor.name}>
                    <button type="button" onClick={() => onChoose(`#${anchor.name}`)}>
                      <strong>{anchor.label}</strong>
                      <span>#{anchor.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="dos-picker-filters">
            <input
              type="search"
              aria-label="Search pages and records"
              placeholder="Search pages, services, case studies and posts by title"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <p role="status" className="dos-picker-status">
            {state === 'error'
              ? 'Pages could not be loaded. Close this and try again.'
              : state === 'ready' && !found.length
                ? 'Nothing matches.'
                : ''}
          </p>
          <ul className="dos-link-list" aria-label="Pages and records">
            {found.map((item) => (
              <li key={`${item.collection}:${item.id}`}>
                <button type="button" onClick={() => void choose(item)}>
                  <strong>{item.title}</strong>
                  <span>
                    {kinds.find((k) => k.collection === item.collection)?.label} ·{' '}
                    {docPath(item.collection, item)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </dialog>
  )
}

// A section's anchor name. Typed text becomes a valid name (lower case, hyphens) when the field is
// left; a name another section on the page already uses is flagged.
export function AnchorField({
  value,
  onChange,
  readOnly,
}: {
  value: string | undefined
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  // Puck renders the fields panel twice (one hidden), so its field id is not unique.
  const id = useId()
  const content = usePuck((s) => s.appState.data.content)
  const name = value || ''
  const uses = name
    ? anchorsOf({ root: {}, content } as Composition).filter((a) => a.name === name).length
    : 0
  return (
    <div className="dos-link-field">
      <label htmlFor={id} className="dos-link-label">
        Anchor name (optional)
      </label>
      <input
        id={id}
        type="text"
        value={name}
        readOnly={readOnly}
        placeholder="e.g. our-team"
        onChange={(event) =>
          onChange(event.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))
        }
        onBlur={() => name && onChange(toAnchor(name))}
      />
      <p className="dos-link-hint">
        {uses > 1
          ? 'Another section on this page already uses this name. Choose a different one.'
          : name
            ? `Link to this section with #${name}.`
            : 'Give this section a name to link straight to it.'}
      </p>
    </div>
  )
}
