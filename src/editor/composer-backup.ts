// A copy of unsaved composer changes in this browser, so closing the tab, a crash or a lost
// connection doesn't lose work. One copy per record and language, removed when the changes are
// saved or discarded, and ignored after a week. It never leaves the browser.
export type Backup = { composition: unknown; base: string; at: string }
const week = 7 * 24 * 60 * 60 * 1000
export const backupKey = (collection: string, id: number, locale: string) =>
  `designos-composer:${collection}:${id}:${locale}`

export function readBackup(key: string, now = Date.now()): Backup | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const backup = JSON.parse(raw) as Backup
    if (!backup?.at || !backup.base || now - Date.parse(backup.at) > week) {
      window.localStorage.removeItem(key)
      return null
    }
    return backup
  } catch {
    return null
  }
}
export function writeBackup(key: string, composition: unknown, base: string) {
  try {
    const backup: Backup = { composition, base, at: new Date().toISOString() }
    window.localStorage.setItem(key, JSON.stringify(backup))
  } catch {
    // Storage full or blocked (private browsing): the composer still works without a backup.
  }
}
export function clearBackup(key: string) {
  try {
    window.localStorage.removeItem(key)
  } catch {}
}
// The same sections in any key order (Puck adds an empty `zones` object, which stores nothing).
export function sameComposition(a: unknown, b: unknown) {
  const empty = (v: unknown) => !!v && typeof v === 'object' && !Object.keys(v).length
  const normalize = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(normalize)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .filter(([name, item]) => item !== undefined && !(name === 'zones' && empty(item)))
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([key, item]) => [key, normalize(item)]),
          )
        : v
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b))
}
