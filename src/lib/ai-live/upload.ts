import { APIError } from 'payload'

// The image types the media library accepts. SVG is refused: it can carry scripts.
const imageTypes: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
}
export function checkUpload(file: { name: string; mimetype: string }) {
  const extension = file.name.toLowerCase().split('.').pop() || ''
  if (extension === 'svg' || /svg/i.test(file.mimetype))
    throw new APIError(
      'SVG images are not accepted, because they can contain scripts. Export it as PNG or WebP and upload that.',
      400,
    )
  if (!imageTypes[extension] || imageTypes[extension] !== file.mimetype)
    throw new APIError('Upload a JPEG, PNG, WebP or AVIF image.', 400)
}
