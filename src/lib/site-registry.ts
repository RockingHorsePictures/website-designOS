import type { CollectionConfig, GlobalConfig } from 'payload'
import type { ComponentType } from 'react'
import type { Navigation, SiteSetting } from '../payload-types'
import type { TextKey } from './interface-text/english'

// Types for a site's own registries under src/site (docs/SECTIONS.md, "Where site code lives").

// A site collection. `release: true` freezes its records into every site release, so the public
// site can show them; leave it off for records only people in the admin use.
export type SiteCollection = CollectionConfig & { release?: boolean }
export type SiteGlobal = GlobalConfig & { release?: boolean }

// What the public site's frame receives (server components).
export type SiteChromeProps = {
  settings: SiteSetting
  navigation: Navigation
  locale: string
  // The page's address on the site, without a language or Preview prefix ("/services/branding"):
  // compare menu links with it (linkState, itemActive in src/lib/navigation.ts).
  path: string
  // Languages the site publishes, with links to this page in each.
  languages: { code: string; label: string; href: string; current: boolean }[]
  // Interface phrases in this language (src/lib/interface-text): use them for fixed wording such
  // as navigation labels, so the header and footer read right in every language.
  text: Record<TextKey, string>
  // Whether the Theme offers dark colours: show a ColorModeToggle (src/components/site) if so.
  darkMode: boolean
}
export type SiteLayout = {
  Header?: ComponentType<SiteChromeProps>
  Footer?: ComponentType<SiteChromeProps>
  beforeMain?: ComponentType<SiteChromeProps>
  afterMain?: ComponentType<SiteChromeProps>
}

// The Payload configuration without Design OS's own `release` flag.
export function withoutReleaseFlag<T extends { release?: boolean }>(entry: T): Omit<T, 'release'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { release, ...config } = entry
  return config
}
