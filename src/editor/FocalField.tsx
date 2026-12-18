'use client'
import { createUsePuck } from '@puckeditor/core'
import type { KeyboardEvent, MouseEvent } from 'react'
import { useKnownMedia } from './MediaPicker'

// The focal point for one use of an image: click the part that must stay in view when the design
// crops it, or move it with the arrow keys. Without one, the focal point set in Media is used.
// The image is the field's sibling `image` (a mediaRef), read from the selected section's props.
type Focal = { x: number; y: number } | null | undefined
const usePuck = createUsePuck()
const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)))

// Reads a path such as `items[2].media.image` from an object.
export function readPath(value: unknown, path: string): unknown {
  return path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
    .reduce<unknown>(
      (at, key) =>
        at && typeof at === 'object' ? (at as Record<string, unknown>)[key] : undefined,
      value,
    )
}

export function FocalField({
  label,
  name,
  value,
  onChange,
  readOnly,
}: {
  label: string
  name: string
  value: Focal
  onChange: (value: Focal) => void
  readOnly?: boolean
}) {
  const props = usePuck((s) => s.selectedItem?.props)
  const imageID = readPath(props, name.replace(/focal$/, 'image'))
  const media = useKnownMedia(typeof imageID === 'number' ? imageID : null)
  const x = value?.x ?? media?.focalX ?? 50
  const y = value?.y ?? media?.focalY ?? 50

  function pick(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width || !box.height) return
    onChange({
      x: clamp(((event.clientX - box.left) / box.width) * 100),
      y: clamp(((event.clientY - box.top) / box.height) * 100),
    })
  }
  function move(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.shiftKey ? 10 : 5
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const by = moves[event.key]
    if (!by) return
    event.preventDefault()
    onChange({ x: clamp(x + by[0]), y: clamp(y + by[1]) })
  }

  return (
    <div className="dos-focal-field" role="group" aria-label={label}>
      <span className="dos-media-field-label">{label}</span>
      {media?.url ? (
        <>
          <button
            type="button"
            className="dos-focal-pick"
            disabled={readOnly}
            onClick={pick}
            onKeyDown={move}
            aria-label={`Focal point: ${x}% across, ${y}% down. Click the part to keep in view, or use the arrow keys.`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a small copy of a library image. */}
            <img src={media.url} alt="" draggable={false} />
            <span className="dos-focal-dot" style={{ left: `${x}%`, top: `${y}%` }} />
          </button>
          <span className="dos-focal-note">
            {value ? 'Set for this use.' : 'Using the focal point set in Media.'}
          </span>
          {value && !readOnly && (
            <button type="button" className="dos-focal-reset" onClick={() => onChange(null)}>
              Use the one set in Media
            </button>
          )}
        </>
      ) : (
        <span className="dos-focal-note">Choose an image first.</span>
      )}
    </div>
  )
}
