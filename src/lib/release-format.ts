import release from '../../designos-release.json'
import type { Snapshot } from './releases'

// Site releases are stored in a format (`formatVersion`) and record the Design OS version that made
// them (`designosVersion`). Reading never takes the site down: older formats are upcast, a newer
// format with the same overall shape is read as this one (formats stay readable by older code, see
// Snapshot), and one that can't be read shows no published content and is logged.
export const releaseFormat: number = release.releaseFormat
export const designosVersion: string = release.version

type Raw = Record<string, unknown>
// Each turns a snapshot in format n into format n + 1. Format 1 is the first, so none yet.
export const releaseUpcasters: Record<number, (snapshot: Raw) => Raw> = {}

const isObject = (value: unknown): value is Raw =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const readable = (snapshot: unknown): snapshot is Snapshot =>
  isObject(snapshot) && isObject(snapshot.collections) && isObject(snapshot.globals)

export function readReleaseSnapshot(
  stored: { id: unknown; formatVersion?: number | null; snapshot: unknown },
  options: { format?: number; upcasters?: typeof releaseUpcasters; log?: (m: string) => void } = {},
): Snapshot | null {
  const { format = releaseFormat, upcasters = releaseUpcasters, log = console.error } = options
  let from = typeof stored.formatVersion === 'number' ? stored.formatVersion : 1
  let snapshot = stored.snapshot
  try {
    while (from < format && isObject(snapshot)) {
      const step = upcasters[from]
      if (!step) break
      snapshot = step(snapshot)
      from++
    }
  } catch (error) {
    log(`[designos] Release #${stored.id}: upcasting format ${from} failed (${String(error)}).`)
    return null
  }
  if (!readable(snapshot)) {
    log(
      `[designos] Release #${stored.id} (format ${stored.formatVersion}) can't be read by this code (format ${format}). The site shows no published content until it is published again.`,
    )
    return null
  }
  if (from !== format)
    log(
      `[designos] Release #${stored.id} is in format ${stored.formatVersion}; this code reads format ${format}. Reading it as format ${format}.`,
    )
  return snapshot
}
