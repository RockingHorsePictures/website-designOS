import Image from 'next/image'
import { SiteLink } from '@/components/site/SiteLink'
import { CookieSettingsLink } from '@/components/site/SiteChrome'
import { imageSrc } from '@/lib/urls'
import type { SiteChromeProps } from '@/lib/site-registry'

// Design OS's default header and footer. A site replaces either in src/site/layout.tsx.
export function DefaultHeader({ settings, navigation, languages }: SiteChromeProps) {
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
      <nav aria-label="Main navigation">
        {navigation.primary?.map((l) => (
          <SiteLink key={l.id} href={l.url}>
            {l.label}
          </SiteLink>
        ))}
      </nav>
      {languages.length > 1 && (
        <nav aria-label="Language" className="language-switcher">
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
    </header>
  )
}

export function DefaultFooter({ settings, navigation }: SiteChromeProps) {
  return (
    <footer className="site-footer">
      <p>{settings.footerText}</p>
      <nav aria-label="Footer navigation">
        {navigation.footer?.map((l) => (
          <SiteLink href={l.url} key={l.id}>
            {l.label}
          </SiteLink>
        ))}
        {settings.analytics?.provider === 'ga4' && <CookieSettingsLink />}
      </nav>
    </footer>
  )
}
