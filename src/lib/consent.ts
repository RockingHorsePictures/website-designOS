// Cookie consent (Consent Mode v2). Shared by the server (which services a site uses) and the
// banner in the browser (src/components/site/SiteChrome.tsx). A plain module: no React.
//
// Categories: Necessary (always on, never asked), Analytics and Marketing. A visitor's answer is
// kept in their browser with the list of services it covered. When the site adds a service (or a
// service in a new category), returning visitors are asked again; changing the banner's wording,
// or removing a service, does not ask again.

import { scriptConsentItems, type ScriptSettings } from './site-scripts'

export type ConsentCategory = 'analytics' | 'marketing'
export const consentCategories: ConsentCategory[] = ['analytics', 'marketing']

// A service that needs consent, as `<category>:<service>`, e.g. `analytics:ga4`.
export type ConsentItem = `${ConsentCategory}:${string}`

type ConsentSettings = { analytics?: { provider?: string | null } | null } & ScriptSettings

// The services on this site that need a visitor's consent: Google Analytics and the script slots
// outside Necessary (src/lib/site-scripts.ts). Cookie-free analytics (Vercel, Plausible, Fathom,
// Umami) set no cookies and need none.
export function consentItems(settings: ConsentSettings | null | undefined): ConsentItem[] {
  const items: ConsentItem[] = []
  if (settings?.analytics?.provider === 'ga4') items.push('analytics:ga4')
  return [...items, ...scriptConsentItems(settings)]
}
export const consentCategoriesOf = (items: ConsentItem[]) =>
  consentCategories.filter((c) => items.some((item) => item.startsWith(`${c}:`)))

export type ConsentRecord = {
  v: 1
  // The services the visitor was asked about.
  items: string[]
  analytics: boolean
  marketing: boolean
  at: string
}
export const consentStorageKey = 'designos-consent'
// The previous, uncategorised answer (Google Analytics only); replaced by the first new answer.
export const legacyConsentKey = 'designos-analytics-consent'

export function parseConsent(raw: string | null | undefined): ConsentRecord | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<ConsentRecord>
    if (
      value?.v !== 1 ||
      !Array.isArray(value.items) ||
      !value.items.every((item) => typeof item === 'string') ||
      typeof value.analytics !== 'boolean' ||
      typeof value.marketing !== 'boolean'
    )
      return null
    return {
      v: 1,
      items: value.items,
      analytics: value.analytics,
      marketing: value.marketing,
      at: String(value.at ?? ''),
    }
  } catch {
    return null
  }
}

// The visitor's answer, or null while they have not answered about every service on the site.
export function currentConsent(
  record: ConsentRecord | null,
  items: ConsentItem[],
): ConsentRecord | null {
  if (!record || items.some((item) => !record.items.includes(item))) return null
  return record
}

export function consentRecord(
  items: ConsentItem[],
  choice: { analytics: boolean; marketing: boolean },
): ConsentRecord {
  return {
    v: 1,
    items: [...items],
    analytics: choice.analytics,
    marketing: choice.marketing,
    at: new Date().toISOString(),
  }
}

// Google's Consent Mode v2 signals: everything denied until the visitor allows it.
export function googleConsent(choice: { analytics: boolean; marketing: boolean } | null) {
  const signal = (on: boolean | undefined) => (on ? 'granted' : 'denied')
  return {
    analytics_storage: signal(choice?.analytics),
    ad_storage: signal(choice?.marketing),
    ad_user_data: signal(choice?.marketing),
    ad_personalization: signal(choice?.marketing),
  }
}
