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
  // How the main content changes when a visitor follows a link to another page (a view
  // transition; browsers without them simply change the page). Design OS styles 'fade' and
  // 'rise'; any other name is a class the site styles itself in styles.css, with
  // ::view-transition-old(.name) and ::view-transition-new(.name). Off by default; reduced
  // motion turns it off. docs/SECTIONS.md, "Motion".
  pageTransition?: string
}

// The page transition's class, if the site has a valid one.
export function pageTransitionOf(layout: Pick<SiteLayout, 'pageTransition'>): string | null {
  const name = layout.pageTransition
  if (!name || name === 'none') return null
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(name))
    throw new Error(
      `src/site/layout.tsx: pageTransition "${name}" must be a lower-case class name (letters, digits and hyphens).`,
    )
  return name
}

// The Payload configuration without Design OS's own `release` flag.
export function withoutReleaseFlag<T extends { release?: boolean }>(entry: T): Omit<T, 'release'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { release, ...config } = entry
  return config
}
