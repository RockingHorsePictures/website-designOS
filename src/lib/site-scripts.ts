// Script slots (Site Settings → Scripts): third-party scripts such as analytics, chat or booking
// widgets. Administrators only, never AI or other roles (src/cms/globals/index.ts). Each script
// loads from an https host on the site's own allowlist, as a file (never inline code), with this
// request's nonce, and only after the visitor allows its category (src/lib/consent.ts), unless an
// administrator marks it Necessary. A plain module: the layout, the page view, Site Settings'
// validation and the Content Security Policy share it.

import type { ConsentItem } from './consent'

export type ScriptCategory = 'necessary' | 'analytics' | 'marketing'
export type ScriptStrategy = 'afterInteractive' | 'lazyOnload'
export type SiteScript = { src: string; category: ScriptCategory; strategy: ScriptStrategy }

type StoredScript = {
  label?: string | null
  src?: string | null
  category?: string | null
  strategy?: string | null
  enabled?: boolean | null
  pages?: (number | string | { id?: number | string } | null)[] | null
}
export type ScriptSettings = {
  scriptHosts?: ({ origin?: string | null } | null)[] | null
  scripts?: (StoredScript | null)[] | null
}

const hostPattern = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?$/

// Why an allowlisted host is refused, or null.
export function hostProblem(origin: unknown): string | null {
  if (typeof origin !== 'string' || !hostPattern.test(origin))
    return 'Use https://host, with no path, for example https://widget.example.com.'
  return null
}
export const allowedHosts = (settings: ScriptSettings | null | undefined) =>
  (settings?.scriptHosts || [])
    .map((h) => h?.origin)
    .filter((origin): origin is string => !hostProblem(origin))

// Why a script address is refused, or null.
export function scriptProblem(src: unknown, hosts: string[]): string | null {
  if (typeof src !== 'string' || !src) return 'Add the script’s address.'
  let url: URL
  try {
    url = new URL(src)
  } catch {
    return 'Use a full https address.'
  }
  if (url.protocol !== 'https:' || url.username || url.password) return 'Use a full https address.'
  if (!hosts.includes(url.origin)) return `Add ${url.origin} to the allowed hosts first.`
  return null
}

const category = (value: unknown): ScriptCategory =>
  value === 'necessary' || value === 'analytics' ? value : 'marketing'
const strategy = (value: unknown): ScriptStrategy =>
  value === 'lazyOnload' ? 'lazyOnload' : 'afterInteractive'
const idOf = (value: unknown) =>
  value && typeof value === 'object' ? (value as { id?: unknown }).id : value

// The scripts that may run: switched on and still on an allowed host (checked again here, in
// case the allowlist changed after a script was added).
function usable(settings: ScriptSettings | null | undefined) {
  const hosts = allowedHosts(settings)
  return (settings?.scripts || []).filter((s): s is StoredScript =>
    Boolean(s && s.enabled !== false && !scriptProblem(s.src, hosts)),
  )
}
const shape = (s: StoredScript): SiteScript => ({
  src: s.src!,
  category: category(s.category),
  strategy: strategy(s.strategy),
})
// Scripts for every page.
export const siteWideScripts = (settings: ScriptSettings | null | undefined) =>
  usable(settings)
    .filter((s) => !s.pages?.length)
    .map(shape)
// Scripts chosen for one page only.
export const pageScripts = (settings: ScriptSettings | null | undefined, pageID: unknown) =>
  usable(settings)
    .filter((s) => s.pages?.some((p) => String(idOf(p)) === String(pageID)))
    .map(shape)

// The services visitors are asked about: every script outside Necessary, wherever it runs, so
// one answer covers the whole site.
export const scriptConsentItems = (settings: ScriptSettings | null | undefined): ConsentItem[] => [
  ...new Set(
    usable(settings)
      .map(shape)
      .filter((s) => s.category !== 'necessary')
      .map((s) => `${s.category}:${s.src}` as ConsentItem),
  ),
]
