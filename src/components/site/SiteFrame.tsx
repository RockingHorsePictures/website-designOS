import Image from 'next/image'
import { SiteLink } from '@/components/site/SiteLink'
import { CookieSettingsLink } from '@/components/site/SiteChrome'
import { ColorModeToggle } from '@/components/site/ColorModeToggle'
import { ResponsiveMenu } from '@/components/site/ResponsiveMenu'
import { consentItems } from '@/lib/consent'
import { imageSrc } from '@/lib/urls'
import type { SiteChromeProps } from '@/lib/site-registry'
import {
  itemActive,
  linkState,
  linkTarget,
  menuOf,
  type MenuItem,
  type MenuLink,
} from '@/lib/navigation'

// Design OS's header and footer, and the parts they are built from. A site replaces either in
// src/site/layout.tsx, and can compose its own from these parts (SiteLogo, MainMenu,
// LanguageSwitcher, FooterNavigation, ResponsiveMenu, ColorModeToggle) or design every piece.
//
// The default menu: a dropdown or mega menu opens as a disclosure (<details>), which works with a
// keyboard and without JavaScript. Where the visitor is shows as aria-current: "page" on the link
// to this page, and the `is-active` class on the top-level item that leads to it (or to a page
// above it). A site's own menu can use menuOf(), linkState() and itemActive() the same way.
function ItemLink({
  link,
  description,
  path,
}: {
  link: MenuLink
  description?: string | null
  path: string
}) {
  if (!link.url) return <span>{link.label}</span>
  const state = linkState(link.url, path)
  return (
    <SiteLink
      href={link.url}
      {...linkTarget(link)}
      aria-current={state === 'page' ? 'page' : undefined}
      className={state ? `is-${state}` : undefined}
    >
      {link.label}
      {description && <small className="site-menu__description">{description}</small>}
    </SiteLink>
  )
}
function MenuEntry({ item, path }: { item: MenuItem; path: string }) {
  const menu = menuOf(item)
  const active = itemActive(item, path) ? 'is-active' : undefined
  if (menu.kind === 'link')
    return item.url ? (
      <li className={active}>
        <ItemLink link={item} path={path} />
      </li>
    ) : null
  return (
    <li className={active}>
      <details className={`site-menu__menu site-menu__menu--${menu.kind}`}>
        <summary>{item.label}</summary>
        <div className="site-menu__panel">
          {item.url && (
            <p className="site-menu__overview">
              <ItemLink link={item} description={item.description} path={path} />
            </p>
          )}
          {menu.kind === 'dropdown' ? (
            <ul>
              {menu.links.map((link) => (
                <li key={link.id}>
                  <ItemLink link={link} description={link.description} path={path} />
                </li>
              ))}
            </ul>
          ) : (
            menu.columns.map((column) => (
              <div key={column.id} className="site-menu__column">
                <p className="site-menu__title">
                  <ItemLink link={{ label: column.title, url: column.url }} path={path} />
                </p>
                <ul>
                  {column.links?.map((link) => (
                    <li key={link.id}>
                      <ItemLink link={link} description={link.description} path={path} />
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </details>
    </li>
  )
}

// The company's logo (Site Settings), or its name, linking home.
// The logo's shown size: its own proportions, within 240 × 64 pixels. Given to the image as its
// width and height, so the header has its final size before the logo loads (no layout shift).
export function logoSize(logo: { width?: number | null; height?: number | null }) {
  const width = logo.width || 240
  const height = logo.height || 80
  const scale = Math.min(1, 240 / width, 64 / height)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export function SiteLogo({ settings }: Pick<SiteChromeProps, 'settings'>) {
  const logo = settings.logo && typeof settings.logo === 'object' ? settings.logo : null
  return (
    <SiteLink href="/" className="site-logo">
      {logo?.url ? (
        <Image
          src={imageSrc(logo.url)}
          alt={settings.companyName}
          {...logoSize(logo)}
          unoptimized
        />
      ) : (
        settings.companyName
      )}
    </SiteLink>
  )
}

// The main menu (Navigation → Main menu), with dropdowns, mega menus and where the visitor is.
export function MainMenu({ navigation, text, path }: SiteChromeProps) {
  return (
    <nav aria-label={text.mainNavigation}>
      <ul className="site-menu">
        {navigation.primary?.map((item) => (
          <MenuEntry key={item.id} item={item} path={path} />
        ))}
      </ul>
    </nav>
  )
}

// Links to this page in each language the site publishes (nothing when there is one).
export function LanguageSwitcher({ languages, text }: SiteChromeProps) {
  if (languages.length < 2) return null
  return (
    <nav aria-label={text.languageSwitcher} className="language-switcher">
      {languages.map((language) => (
        <a
          key={language.code}
          href={language.href}
          hrefLang={language.code}
          lang={language.code}
          aria-current={language.current ? 'true' : undefined}
        >
          {language.label}
        </a>
      ))}
    </nav>
  )
}

// The footer's links (Navigation → Footer) and, when the site asks for consent, Cookie settings.
export function FooterNavigation({ settings, navigation, text, path }: SiteChromeProps) {
  return (
    <nav aria-label={text.footerNavigation}>
      {navigation.footer?.map((l) => (
        <SiteLink
          href={l.url}
          key={l.id}
          {...linkTarget(l)}
          aria-current={linkState(l.url, path) === 'page' ? 'page' : undefined}
        >
          {l.label}
        </SiteLink>
      ))}
      {consentItems(settings).length > 0 && <CookieSettingsLink />}
    </nav>
  )
}

export function DefaultHeader(chrome: SiteChromeProps) {
  return (
    <header className="site-header">
      <SiteLogo settings={chrome.settings} />
      <ResponsiveMenu>
        <MainMenu {...chrome} />
        <LanguageSwitcher {...chrome} />
      </ResponsiveMenu>
      {chrome.darkMode && <ColorModeToggle />}
    </header>
  )
}

export function DefaultFooter(chrome: SiteChromeProps) {
  return (
    <footer className="site-footer">
      <p>{chrome.settings.footerText}</p>
      <FooterNavigation {...chrome} />
    </footer>
  )
}
