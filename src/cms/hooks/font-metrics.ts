import type { CollectionBeforeChangeHook } from 'payload'
import { fallbackMetrics } from '../../lib/font-metrics'
import { readStoredFile } from '../storage/exists'

// Fallback figures for each uploaded font (src/lib/font-metrics.ts), measured whenever a file is
// uploaded or replaced and never taken from what a client sends. A font uploaded before this
// gets them the next time it is saved, from its stored file.
export const fontMetrics: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (req.file?.data?.length) {
    data.metrics = fallbackMetrics(req.file.data)
    return data
  }
  data.metrics = originalDoc?.metrics ?? null
  if (!data.metrics && originalDoc?.filename) {
    const stored = await readStoredFile(req.payload, 'fonts', originalDoc).catch(() => null)
    if (stored) data.metrics = fallbackMetrics(stored)
  }
  return data
}
