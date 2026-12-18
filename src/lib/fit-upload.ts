// Hosted sites accept uploads up to 4.5 MB (Vercel's request size limit), and phone photos are
// often bigger. Images over the limit are shrunk in the browser before they are sent: redrawn at
// most 4096px on the long edge (the site never shows more than 1600px) at high quality, then
// smaller until they fit. Smaller images upload untouched. Owner decision: no direct-to-storage
// uploads, and the full-size original of a shrunk image is not kept.
export const uploadLimit = '4.5 MB'
export const longEdge = 4096
// Room for the rest of the request (form fields, multipart boundaries) under the 4.5 MB limit.
export const fitBytes = 4_000_000
export const uploadLimitNote = `Images up to ${uploadLimit} upload as they are; bigger ones are shrunk to fit (at most ${longEdge}px across) before uploading. JPEG, PNG, WebP or AVIF.`

const shrinkable = /^image\/(jpeg|png|webp|avif)$/

export const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`

// The message for a request the host refused as too large (HTTP 413).
export const tooLargeMessage = `This image is over the ${uploadLimit} upload limit and could not be shrunk in this browser. Make it smaller (for example, export it at most ${longEdge}px across) and try again.`

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

// Returns the file to upload: the same file when it already fits (or cannot be shrunk here), or
// a shrunk copy. JPEG stays JPEG; other formats become WebP, which keeps transparency.
export async function fitUpload(file: File): Promise<File> {
  if (file.size <= fitBytes || !shrinkable.test(file.type) || typeof document === 'undefined')
    return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return file
  }
  const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp'
  let scale = Math.min(1, longEdge / Math.max(bitmap.width, bitmap.height))
  let best: Blob | null = null
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      if (!context) return file
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.9, 0.82]) {
        const blob = await encode(canvas, type, quality)
        // A browser that can't write this format returns PNG instead: keep looking.
        if (blob && blob.type === type && (!best || blob.size < best.size)) best = blob
        if (best && best.size <= fitBytes) break
      }
      if (best && best.size <= fitBytes) break
      scale *= 0.8
    }
  } finally {
    bitmap.close()
  }
  if (!best || best.size >= file.size) return file
  const extension = type === 'image/jpeg' ? 'jpg' : 'webp'
  const name = `${file.name.replace(/\.[^.]+$/, '') || 'image'}.${extension}`
  return new File([best], name, { type, lastModified: file.lastModified })
}
