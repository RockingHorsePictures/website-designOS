import Image from 'next/image'
import { SiteLink } from '@/components/site/SiteLink'
import { CookieSettingsLink } from '@/components/site/SiteChrome'
import { ColorModeToggle } from '@/components/site/ColorModeToggle'
import { consentItems } from '@/lib/consent'
import { imageSrc } from '@/lib/urls'
import type { SiteChromeProps } from '@/lib/site-registry'
import { linkTarget, menuOf, type MenuItem, type MenuLink } from '@/lib/navigation'

// The default menu: a dropdown or mega menu opens as a disclosure (<details>), which works with a
// keyboard and without JavaScript. A site's own header (src/site/layout.tsx) can use menuOf() to
// design its own.
function ItemLink({ link, description }: { link: MenuLink; description?: string | null }) {
  if (!link.url) return <span>{link.label}</span>
  return (
    <SiteLink href={link.url} {...linkTarget(link)}>
      {link.label}
      {description && <small className="site-menu__description">{description}</small>}
    </SiteLink>
  )
}
function MenuEntry({ item }: { item: MenuItem }) {
  const menu = menuOf(item)
  if (menu.kind === 'link')
    return item.url ? (
      <li>
        <ItemLink link={item} />
      </li>
    ) : null
  return (
    <li>
      <details className={`site-menu__menu site-menu__menu--${menu.kind}`}>
        <summary>{item.label}</summary>
        <div className="site-menu__panel">
          {item.url && (
            <p className="site-menu__overview">
              <ItemLink link={item} description={item.description} />
            </p>
          )}
          {menu.kind === 'dropdown' ? (
            <ul>
              {menu.links.map((link) => (
                <li key={link.id}>
                  <ItemLink link={link} description={link.description} />
                </li>
              ))}
            </ul>
          ) : (
            menu.columns.map((column) => (
              <div key={column.id} className="site-menu__column">
                <p className="site-menu__title">
                  <ItemLink link={{ label: column.title, url: column.url }} />
                </p>
                <ul>
                  {column.links?.map((link) => (
                    <li key={link.id}>
                      <ItemLink link={link} description={link.description} />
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

// Design OS's default header and footer. A site replaces either in src/site/layout.tsx.
export function DefaultHeader({
  settings,
  navigation,
  languages,
  text,
  darkMode,
}: SiteChromeProps) {
  const logo = settings.logo && typeof settings.logo === 'object' ? settings.logo : null
  return (
    <header className="site-header">
      <SiteLink href="/" className="site-logo">
        {logo?.url ? (
          <Image
            src={imageSrc(logo.url)}
            alt={settings.companyName}
            width={logo.width || 240}
            height={logo.height || 80}
            unoptimized
            style={{ maxWidth: 240, maxHeight: 64, width: 'auto', height: 'auto' }}
          />
        ) : (
          settings.companyName
        )}
      </SiteLink>
      <nav aria-label={text.mainNavigation}>
        <ul className="site-menu">
          {navigation.primary?.map((item) => (
            <MenuEntry key={item.id} item={item} />
          ))}
        </ul>
      </nav>
      {languages.length > 1 && (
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
      )}
      {darkMode && <ColorModeToggle />}
    </header>
  )
}

export function DefaultFooter({ settings, navigation, text }: SiteChromeProps) {
  return (
    <footer className="site-footer">
      <p>{settings.footerText}</p>
      <nav aria-label={text.footerNavigation}>
        {navigation.footer?.map((l) => (
          <SiteLink href={l.url} key={l.id} {...linkTarget(l)}>
            {l.label}
          </SiteLink>
        ))}
        {consentItems(settings).length > 0 && <CookieSettingsLink />}
      </nav>
    </footer>
  )
}
