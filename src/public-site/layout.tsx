import { CodePreviewBanner } from '@/components/site/CodePreviewBanner'
import { EditBar } from '@/components/site/EditBar'
import '@/styles/layers.css'
import '@/styles/code-preview.css'
import { enterSite, siteCMS, siteView, siteSnapshot, siteLocale, siteText } from '@/lib/site'
import '@/styles/proof.css'
import '@/styles/media.css'
import '@/styles/typography.css'
// The site's own styles come after Design OS's (src/site/styles.css).
import '@/site/styles.css'
import { previewUser } from '@/lib/cms'
import {
  darkTokenDefaults,
  offersDark,
  schemeOf,
  themeCSS,
  tokenDefaults,
  validColor,
} from '@/design-system/tokens'
import type { Metadata, Viewport } from 'next'
import { typographyStyle } from '@/design-system/typography'
import { CustomFonts } from '@/design-system/CustomFonts'
import { draftMode, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { LiveRefresh } from '@/editor/LiveRefresh'
import { Measure } from '@/components/site/Measure'
import { imageSrc, siteOrigin } from '@/lib/urls'
import { rtlLocales, defaultLocale } from '@/lib/locales'
import { liveScriptSources } from '@/lib/csp'
import { comingSoonStyle } from '@/lib/coming-soon'
import { InterfaceTextProvider } from '@/components/site/InterfaceText'
import { clientTextKeys } from '@/lib/interface-text/english'
import {
  Analytics,
  Announcement,
  ConsentBanner,
  MotionObserver,
  SiteScripts,
} from '@/components/site/SiteChrome'
import { allowedHosts, siteWideScripts } from '@/lib/site-scripts'
import { consentItems } from '@/lib/consent'

// The public site's root layout, for Live (src/app/(site), cached at the CDN) and for Preview,
// workspace previews and request-dependent Live pages (src/app/(draft), rendered per request).
// The header and footer are part of each page (PageFrame), which knows its own address.
export type SiteParams = Promise<{ view?: string; locale: string }>

export async function generateSiteMetadata({ params }: { params: SiteParams }): Promise<Metadata> {
  enterSite(await params)
  const settings = await (await siteCMS()).findGlobal({ slug: 'site-settings' })
  const company = settings.companyName || ''
  const icon = settings.siteIcon && typeof settings.siteIcon === 'object' ? settings.siteIcon : null
  const verification = (settings as { verification?: { google?: string; bing?: string } })
    .verification
  const bing = verification?.bing || process.env.BING_SITE_VERIFICATION
  return {
    // Relative share images and alternates resolve against the site's own address.
    metadataBase: new URL(siteOrigin()),
    // Pages that compose their own title ("Services | Company") give it as `absolute`; the rest
    // (search, not found) get the company added here.
    title: company ? { template: `%s | ${company}`, default: company } : undefined,
    applicationName: company || undefined,
    robots: {
      index: (await siteView()) === 'live' && Boolean(await siteSnapshot()),
      follow: (await siteView()) === 'live',
    },
    ...(icon?.url ? { icons: { icon: imageSrc(icon.url), apple: imageSrc(icon.url) } } : {}),
    verification: {
      google: verification?.google || process.env.GOOGLE_SITE_VERIFICATION,
      other: bing ? { 'msvalidate.01': bing } : undefined,
    },
  }
}

// The browser's interface colour (address bar on phones) follows the theme's page colour, and
// built-in controls (scrollbars, form fields) match a light or dark page; with dark colours, each
// follows the device's setting.
export async function generateSiteViewport({ params }: { params: SiteParams }): Promise<Viewport> {
  enterSite(await params)
  const theme = (await (await siteCMS()).findGlobal({ slug: 'theme' })) as {
    canvas?: unknown
    colorModes?: unknown
    dark?: { canvas?: unknown }
  }
  const canvas = validColor(theme.canvas) ? theme.canvas : tokenDefaults.canvas
  if (offersDark(theme)) {
    const dark = validColor(theme.dark?.canvas) ? theme.dark.canvas : darkTokenDefaults.canvas
    return {
      width: 'device-width',
      initialScale: 1,
      themeColor: [
        { media: '(prefers-color-scheme: light)', color: canvas },
        { media: '(prefers-color-scheme: dark)', color: dark },
      ],
      colorScheme: 'light dark',
    }
  }
  return {
    width: 'device-width',
    initialScale: 1,
    themeColor: canvas,
    colorScheme: schemeOf(canvas),
  }
}

async function exitPreview() {
  'use server'
  ;(await draftMode()).disable()
  redirect('/')
}

export async function SiteLayout({
  params,
  children,
}: {
  params: SiteParams
  children: React.ReactNode
}) {
  const route = await params
  enterSite(route)
  // Only pages rendered per request have a nonce; cached Live pages have none (src/lib/csp.ts).
  const cached = !route.view
  const nonce = cached ? undefined : (await headers()).get('x-nonce') || undefined
  const view = await siteView()
  if (view !== 'workspace' && !(await siteSnapshot())) {
    // Before the first publication there is no release, so only the built-in phrases.
    const { t } = await siteText()
    const language = await siteLocale()
    return (
      <html lang={language} dir={rtlLocales.includes(language) ? 'rtl' : 'ltr'}>
        <body>
          <CodePreviewBanner />
          {/* Live visitors normally get this page with 503 from src/proxy.ts. */}
          <main id="main" style={comingSoonStyle}>
            <h1>{t('comingSoon')}</h1>
            <p>{t('comingSoonMessage')}</p>
          </main>
        </body>
      </html>
    )
  }
  const payload = await siteCMS()
  const [settings, theme, user, locale, { text, t }] = await Promise.all([
    payload.findGlobal({ slug: 'site-settings' }),
    payload.findGlobal({ slug: 'theme' }),
    previewUser(),
    siteLocale(),
    siteText(),
  ])
  const announcement = settings.announcement
  const analytics = settings.analytics
  const tracking = view === 'live' && analytics?.provider && analytics.provider !== 'none'
  const consent = consentItems(settings)
  // Script slots run on Live and Preview, not in workspace previews of unsaved work.
  const scripts = view === 'workspace' ? [] : siteWideScripts(settings)
  const scriptHosts = allowedHosts(settings)
  return (
    <html
      lang={locale === defaultLocale ? settings.language || locale : locale}
      dir={rtlLocales.includes(locale) ? 'rtl' : 'ltr'}
    >
      {/* A root layout (App Router), though outside src/app. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        {/* The theme's tokens (src/design-system/tokens.ts): validated values only. */}
        <style dangerouslySetInnerHTML={{ __html: themeCSS(theme) }} />
        {/* The visitor's light or dark choice, applied before the page paints. */}
        {/* Synchronous on purpose: it must run before the first paint, or a visitor who chose the
            other mode sees the page flash. It is tiny and same-origin. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        {offersDark(theme) && <script src="/designos/color-mode.js" nonce={nonce} />}
        {cached && (
          <meta
            httpEquiv="Content-Security-Policy"
            content={liveScriptSources({
              analytics: tracking ? analytics : null,
              turnstile: Boolean(process.env.TURNSTILE_SITE_KEY),
              scriptHosts: settings.scripts?.length ? scriptHosts : [],
              development: process.env.NODE_ENV === 'development',
            })}
          />
        )}
      </head>
      <body className="site-typography" style={typographyStyle(theme)}>
        <CustomFonts theme={theme} />
        <InterfaceTextProvider
          text={Object.fromEntries(clientTextKeys.map((key) => [key, text[key]]))}
        >
          <CodePreviewBanner />
          {view === 'preview' && (
            <aside className="notice">
              Site Preview — these changes are not Live. <a href="/admin">Return to editor</a>
            </aside>
          )}
          {user && <LiveRefresh serverURL={siteOrigin()} />}
          {/* Page speed and visits from AI assistants, anonymously (src/lib/measure.ts). */}
          {view === 'live' && analytics?.measure !== false && <Measure />}
          <a className="skip" href="#main">
            {t('skipToContent')}
          </a>
          {announcement?.enabled && announcement.text && (
            <Announcement
              text={announcement.text}
              linkLabel={announcement.linkLabel}
              linkURL={announcement.linkURL}
              dismissible={announcement.dismissible}
            />
          )}
          {user && (
            // data-preview-bar: hidden in design screenshots (scripts/screenshot.ts).
            <aside className="notice" data-preview-bar>
              Authenticated draft preview
              <form action={exitPreview}>
                <button>Exit preview</button>
              </form>
            </aside>
          )}
          {children}
          <MotionObserver />
          <EditBar />
          {tracking && (
            <Analytics
              nonce={nonce}
              provider={analytics.provider as 'vercel'}
              siteId={analytics.siteId}
              scriptURL={analytics.scriptURL}
              consentItems={consent}
            />
          )}
          {scripts.length > 0 && <SiteScripts scripts={scripts} items={consent} nonce={nonce} />}
          {/* Shown in Preview too, so the wording can be checked before it goes Live. */}
          {consent.length > 0 && (
            <ConsentBanner
              items={consent}
              message={settings.consent?.message}
              policyURL={settings.consent?.policyURL}
            />
          )}
        </InterfaceTextProvider>
      </body>
    </html>
  )
}
