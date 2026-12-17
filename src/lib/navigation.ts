import type { Navigation } from '../payload-types'

// The main menu's shape (src/cms/globals/index.ts): a top item is a link, or opens a dropdown of
// links, or a mega menu of titled columns of links. A site's design decides how each looks; these
// helpers give it, and the site audit, the links that are actually shown.
export type MenuItem = NonNullable<Navigation['primary']>[number]
export type MenuLink = { label: string; url?: string | null; newTab?: boolean | null }

export type Menu =
  | { kind: 'link'; item: MenuItem }
  | { kind: 'dropdown'; item: MenuItem; links: NonNullable<MenuItem['links']> }
  | { kind: 'mega'; item: MenuItem; columns: NonNullable<MenuItem['columns']> }

// Links and columns kept from an earlier choice stay stored but are not shown.
export function menuOf(item: MenuItem): Menu {
  if (item.menu === 'dropdown') return { kind: 'dropdown', item, links: item.links ?? [] }
  if (item.menu === 'mega') return { kind: 'mega', item, columns: item.columns ?? [] }
  return { kind: 'link', item }
}

// Attributes for a link that opens in a new tab.
export const linkTarget = (link: { newTab?: boolean | null }) =>
  link.newTab ? ({ target: '_blank', rel: 'noopener noreferrer' } as const) : {}

// Every shown link in every menu, named for messages ("Services › Branding").
export function navigationLinks(
  navigation: Pick<Navigation, 'primary' | 'secondary' | 'footer'>,
): { name: string; url: string }[] {
  const out: { name: string; url: string }[] = []
  const add = (name: string, url?: string | null) => url && out.push({ name, url })
  for (const item of navigation.primary ?? []) {
    add(item.label, item.url)
    const menu = menuOf(item)
    if (menu.kind === 'dropdown')
      for (const link of menu.links) add(`${item.label} › ${link.label}`, link.url)
    if (menu.kind === 'mega')
      for (const column of menu.columns) {
        add(`${item.label} › ${column.title}`, column.url)
        for (const link of column.links ?? [])
          add(`${item.label} › ${column.title} › ${link.label}`, link.url)
      }
  }
  for (const link of [...(navigation.secondary ?? []), ...(navigation.footer ?? [])])
    add(link.label, link.url)
  return out
}

// Where a link points relative to the page being shown: the page itself ('page'), a page under
// it ('section', as /services for /services/branding), or elsewhere (null). Only site paths are
// compared; the home page is current only on itself.
const pathOf = (url: string) => {
  if (!url.startsWith('/') || url.startsWith('//')) return null
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '')
  return path || '/'
}
export function linkState(
  url: string | null | undefined,
  current: string,
): 'page' | 'section' | null {
  const target = url ? pathOf(url) : null
  const here = pathOf(current)
  if (!target || !here) return null
  if (target === here) return 'page'
  return target !== '/' && here.startsWith(`${target}/`) ? 'section' : null
}
// Whether a top-level item, or anything in its dropdown or mega menu, leads to the current page or
// one above it: the item to mark as where the visitor is.
export function itemActive(item: MenuItem, current: string): boolean {
  const menu = menuOf(item)
  const urls = [
    item.url,
    ...(menu.kind === 'dropdown' ? menu.links.map((link) => link.url) : []),
    ...(menu.kind === 'mega'
      ? menu.columns.flatMap((column) => [column.url, ...(column.links ?? []).map((l) => l.url)])
      : []),
  ]
  return urls.some((url) => linkState(url, current) !== null)
}
