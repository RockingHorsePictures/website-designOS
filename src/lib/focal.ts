// The focal point set on an image in Media (Payload's focal point, 0–100 across and down). Wherever
// an image is cropped (object-fit: cover, a fixed shape), this keeps that point in view.
export type Focal = { focalX?: number | null; focalY?: number | null } | null | undefined

const percent = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 50

export function focalPosition(media: Focal) {
  return `${percent(media?.focalX)}% ${percent(media?.focalY)}%`
}
