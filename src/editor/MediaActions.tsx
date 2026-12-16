'use client'
import { useEffect, useRef, useState } from 'react'
import { useDocumentInfo, useField, useForm, useFormModified } from '@payloadcms/ui'
import { fitBytes, fitUpload, megabytes, tooLargeMessage, uploadLimitNote } from '../lib/fit-upload'

// A file chosen in Media's own upload field (new image, or Bulk Upload) that is over the upload
// limit is shrunk to fit before it can be saved; Save waits while that happens.
function useFitChosenFile() {
  const { setUploadStatus } = useDocumentInfo()
  const { value, setValue } = useField<File | null>({ path: 'file' })
  const [note, setNote] = useState('')
  const big = value instanceof File && value.size > fitBytes ? value : null
  useEffect(() => {
    if (!big) return
    let live = true
    setUploadStatus?.('uploading')
    void fitUpload(big)
      .then((fitted) => {
        if (!live) return
        if (fitted === big) return setNote(tooLargeMessage)
        setValue(fitted)
        setNote(
          `Shrunk ${big.name} from ${megabytes(big.size)} to ${megabytes(fitted.size)} to fit the upload limit.`,
        )
      })
      .finally(() => setUploadStatus?.('idle'))
    return () => {
      live = false
    }
  }, [big, setUploadStatus, setValue])
  return big ? `Shrinking ${big.name} (${megabytes(big.size)}) to fit the upload limit…` : note
}

// Image tools on the media edit screen: replace the file everywhere it's used, and suggest alt text.
export function MediaActions() {
  const { id } = useDocumentInfo()
  const fitNote = useFitChosenFile()
  const { dispatchFields, setModified, submit } = useForm()
  const modified = useFormModified()
  const { value: source } = useField<string>({ path: 'altSource' })
  const { value: alt } = useField<string>({ path: 'alt' })
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [replacing, setReplacing] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function replace(chosen: File) {
    // Replacing reloads the page, so edits not yet saved (description, caption, focal point…) are
    // saved first, as Save would. If they can't be saved, nothing is replaced.
    if (modified) {
      setReplacing('Saving your changes…')
      const saved = await submit()
      if (!saved || !saved.res.ok) {
        setReplacing(
          'Your changes could not be saved, so the image was not replaced. Fix what is highlighted, then choose the image again.',
        )
        return
      }
    }
    setReplacing('Preparing the new image…')
    const file = await fitUpload(chosen)
    setReplacing(
      file === chosen
        ? 'Uploading the new image…'
        : `Shrunk from ${megabytes(chosen.size)} to ${megabytes(file.size)} to fit the upload limit. Uploading…`,
    )
    const form = new FormData()
    form.set('file', file)
    form.set('_payload', JSON.stringify({}))
    const res = await fetch(`/api/media/${id}?depth=0`, {
      method: 'PATCH',
      body: form,
      credentials: 'include',
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      setReplacing(
        (res.status === 413 && tooLargeMessage) ||
          body?.errors?.[0]?.message ||
          'The image could not be replaced. Check it is a JPEG, PNG, WebP or AVIF.',
      )
      return
    }
    setReplacing('Replaced. Reloading…')
    window.location.reload()
  }

  return (
    <div className="dos-media-actions">
      <p className="dos-media-limit">{uploadLimitNote}</p>
      {fitNote && <p role="status">{fitNote}</p>}
      {id && (
        <div className="dos-media-replace">
          <p>
            <strong>Replace image</strong>
          </p>
          <p>
            Every page, case study and setting that uses this image shows the new one after your
            next Save to Preview. Previews and Live versions you&rsquo;ve already saved keep the
            current image until then. Unsaved changes here are saved first.
          </p>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void replace(file)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            className="btn btn--style-secondary btn--size-small"
            disabled={Boolean(replacing) && !/^(The image|This image|Your changes)/.test(replacing)}
            onClick={() => input.current?.click()}
          >
            Choose a new image…
          </button>
          {replacing && <p role="status">{replacing}</p>}
        </div>
      )}
      {source === 'ai-draft' && alt && (
        <div className="dos-media-confirm" role="note" aria-label="AI-written description">
          <p>
            AI wrote this description. Check it describes the image accurately (and makes no
            claims), then confirm it or edit it.
          </p>
          <button
            type="button"
            className="btn btn--style-secondary btn--size-small"
            onClick={() => {
              dispatchFields({ type: 'UPDATE', path: 'altSource', value: 'manual' })
              setModified(true)
              setMessage('Confirmed. Save to apply.')
            }}
          >
            Confirm description
          </button>
        </div>
      )}
      <p>Manual image descriptions always work. AI suggestions need human review.</p>
      <button
        type="button"
        disabled={!id || busy}
        onClick={async () => {
          setBusy(true)
          try {
            const res = await fetch(`/api/media-alt/${id}`, { method: 'POST' })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            if (data.text) {
              dispatchFields({ type: 'UPDATE', path: 'alt', value: data.text })
              setMessage('Suggestion loaded. Review it, then save to apply.')
            } else setMessage(data.reason || 'Add a description manually.')
          } catch (e) {
            setMessage(e instanceof Error ? e.message : 'Could not generate description.')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Generating…' : 'Regenerate alt text suggestion'}
      </button>
      <p role="status">{message}</p>
    </div>
  )
}
