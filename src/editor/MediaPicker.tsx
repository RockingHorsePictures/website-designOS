'use client'
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import type { MediaSummary } from '../components/sections'
import { focalPosition } from '../lib/focal'
import { fitUpload, megabytes, tooLargeMessage, uploadLimitNote } from '../lib/fit-upload'

// The composer's image picker. It shows the chosen image and opens the whole media library:
// thumbnails, search by description or file name, folders, paging with no cap, and upload in
// place. A chosen image is remembered (MediaLibrary) so the canvas can show it straight away.
type Library = { known: Record<number, MediaSummary>; remember: (media: MediaSummary) => void }
const MediaLibraryContext = createContext<Library | null>(null)
export const MediaLibraryProvider = MediaLibraryContext.Provider

type Doc = MediaSummary & {
  filename?: string | null
  folder?: number | { id: number } | null
  sizes?: { card?: { url?: string | null } | null } | null
}
type Folder = { id: number; name: string }
const pageSize = 24
const thumb = (doc: Doc) => doc.sizes?.card?.url || doc.url || ''
const describe = (doc: Doc) => doc.alt || doc.caption || doc.filename || `Image ${doc.id}`
const summary = (doc: Doc): MediaSummary => ({
  id: doc.id,
  url: doc.url,
  alt: doc.alt,
  caption: doc.caption,
  decorative: doc.decorative,
  width: doc.width,
  height: doc.height,
  focalX: doc.focalX,
  focalY: doc.focalY,
})

// A library image the composer already knows about (chosen, uploaded or on the page).
export function useKnownMedia(id: number | null | undefined) {
  const library = useContext(MediaLibraryContext)
  return id ? library?.known[id] : undefined
}

export function MediaPickerField({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string
  value: number | null | undefined
  onChange: (value: number | null) => void
  readOnly?: boolean
}) {
  const library = useContext(MediaLibraryContext)
  const [open, setOpen] = useState(false)
  const chosen = value ? library?.known[value] : undefined
  return (
    <div className="dos-media-field" role="group" aria-label={label}>
      <span className="dos-media-field-label">{label}</span>
      {value ? (
        <div className="dos-media-chosen">
          {chosen?.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small thumbnail of a library image.
            <img src={chosen.url} alt="" style={{ objectPosition: focalPosition(chosen) }} />
          ) : (
            <span className="dos-media-missing">Image {value}</span>
          )}
          <span>{chosen ? chosen.alt || chosen.caption || 'No description yet' : ''}</span>
        </div>
      ) : (
        <p className="dos-media-none">No image</p>
      )}
      {!readOnly && (
        <div className="dos-media-actions">
          <button type="button" onClick={() => setOpen(true)}>
            {value ? 'Change image' : 'Choose image'}
          </button>
          {value ? (
            <button type="button" onClick={() => onChange(null)}>
              Remove
            </button>
          ) : null}
        </div>
      )}
      {open && (
        <MediaDialog
          onClose={() => setOpen(false)}
          onChoose={(doc) => {
            library?.remember(summary(doc))
            onChange(doc.id)
            setOpen(false)
          }}
        />
      )}
    </div>
  )
}

function MediaDialog({ onClose, onChoose }: { onClose: () => void; onChoose: (doc: Doc) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [query, setQuery] = useState('')
  const [folder, setFolder] = useState('')
  const [folders, setFolders] = useState<Folder[]>([])
  const [docs, setDocs] = useState<Doc[]>([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'uploading'>('loading')
  const [message, setMessage] = useState('')
  useEffect(() => {
    ref.current?.showModal()
    fetch('/api/payload-folders?limit=500&depth=0&sort=name')
      .then((response) => (response.ok ? response.json() : { docs: [] }))
      .then((result) => setFolders(result.docs as Folder[]))
      .catch(() => {})
  }, [])
  // The library page by page, newest first, filtered by the search and folder.
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({
      depth: '0',
      limit: String(pageSize),
      page: String(page),
      sort: '-createdAt',
    })
    const words = query.trim()
    if (words)
      ['alt', 'caption', 'filename'].forEach((name, index) =>
        params.set(`where[and][0][or][${index}][${name}][like]`, words),
      )
    if (folder) params.set('where[and][1][folder][equals]', folder)
    const timer = setTimeout(
      () =>
        fetch(`/api/media?${params}`, { signal: controller.signal })
          .then((response) => {
            if (!response.ok) throw new Error()
            return response.json()
          })
          .then((result) => {
            setDocs((current) => (page === 1 ? result.docs : [...current, ...result.docs]))
            setMore(Boolean(result.hasNextPage))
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
  }, [query, folder, page])

  async function upload(files: FileList | null) {
    const chosen = files?.[0]
    if (!chosen) return
    setState('uploading')
    setMessage(`Preparing ${chosen.name}…`)
    const file = await fitUpload(chosen)
    const shrunk = file !== chosen
    setMessage(
      shrunk
        ? `Shrunk ${chosen.name} from ${megabytes(chosen.size)} to ${megabytes(file.size)} to fit the upload limit. Uploading…`
        : `Uploading ${file.name}…`,
    )
    const form = new FormData()
    form.append('file', file)
    form.append('_payload', JSON.stringify(folder ? { folder: Number(folder) } : {}))
    try {
      const response = await fetch('/api/media', { method: 'POST', body: form })
      const result = await response.json().catch(() => ({}))
      if (response.status === 413) throw new Error(tooLargeMessage)
      if (!response.ok)
        throw new Error(result.errors?.[0]?.message || 'The image could not be uploaded.')
      setMessage(
        `${shrunk ? `Uploaded, shrunk to ${megabytes(file.size)}.` : 'Uploaded.'} Add a description for it in Media when you can.`,
      )
      onChoose(result.doc as Doc)
    } catch (error) {
      setState('ready')
      setMessage(error instanceof Error ? error.message : 'The image could not be uploaded.')
    }
  }

  return (
    <dialog
      ref={ref}
      className="dos-picker-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => state === 'uploading' && event.preventDefault()}
    >
      <div className="dos-picker-head">
        <h2 id={titleId}>Choose an image</h2>
        <button type="button" onClick={onClose} aria-label="Close" disabled={state === 'uploading'}>
          ×
        </button>
      </div>
      <div className="dos-picker-filters">
        <input
          type="search"
          aria-label="Search images"
          placeholder="Search by description or file name"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(1)
          }}
        />
        <select
          aria-label="Folder"
          value={folder}
          onChange={(event) => {
            setFolder(event.target.value)
            setPage(1)
          }}
        >
          <option value="">All folders</option>
          {folders.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <label className="dos-media-upload">
          Upload new image
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={state === 'uploading'}
            onChange={(event) => void upload(event.target.files)}
          />
        </label>
      </div>
      <p className="dos-media-limit">{uploadLimitNote}</p>
      <p role="status" className="dos-picker-status">
        {state === 'error'
          ? 'The media library could not be loaded. Close this and try again.'
          : message}
      </p>
      {state !== 'loading' && !docs.length && state !== 'error' && (
        <p>{query || folder ? 'No images match.' : 'No images yet. Upload one.'}</p>
      )}
      <ul className="dos-media-grid" aria-label="Images">
        {docs.map((doc) => (
          <li key={doc.id}>
            <button type="button" onClick={() => onChoose(doc)} aria-label={describe(doc)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- library thumbnails. */}
              <img
                src={thumb(doc)}
                alt=""
                loading="lazy"
                style={{ objectPosition: focalPosition(doc) }}
              />
              <span>{describe(doc)}</span>
            </button>
          </li>
        ))}
      </ul>
      {more && (
        <button
          type="button"
          className="dos-picker-more"
          onClick={() => setPage((current) => current + 1)}
        >
          Show more images
        </button>
      )}
    </dialog>
  )
}
