import type { CollectionBeforeChangeHook } from 'payload'
import sharp from 'sharp'
import { readStoredFile } from '../storage/exists'

// A tiny blurred copy of each uploaded image, shown while the image itself loads (next/image
// `placeholder="blur"`). About 300 bytes as a data address, so pages can carry it inline.
export async function blurPlaceholder(image: Buffer): Promise<string | null> {
  try {
    const tiny = await sharp(image, { failOn: 'none' })
      .rotate()
      .resize(16, 16, { fit: 'inside' })
      .blur(1)
      .webp({ quality: 40 })
      .toBuffer()
    return `data:image/webp;base64,${tiny.toString('base64')}`
  } catch {
    return null
  }
}

// Made from the file whenever one is uploaded or replaced; never taken from what a client sends.
// An image uploaded before placeholders existed gets one the next time it is saved, from its
// stored original.
export const mediaPlaceholder: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (req.file?.data?.length) {
    data.placeholder = await blurPlaceholder(req.file.data)
    return data
  }
  data.placeholder = originalDoc?.placeholder ?? null
  if (!data.placeholder && originalDoc?.filename) {
    const original = await readStoredFile(req.payload, 'media', originalDoc).catch(() => null)
    if (original) data.placeholder = await blurPlaceholder(original)
  }
  return data
}
