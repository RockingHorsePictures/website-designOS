import { CodePreviewBanner } from '@/components/site/CodePreviewBanner'
import { EditBar } from '@/components/site/EditBar'
import '@/styles/code-preview.css'
import { enterSite, siteCMS, siteView, siteSnapshot, siteLocale } from '@/lib/site'
import '@/styles/proof.css'
import '@/styles/media.css'
import '@/styles/typography.css'
// The site's own styles come after Design OS's (src/site/styles.css).
import '@/site/styles.css'
import { previewUser } from '@/lib/cms'
import { tokenStyle } from '@/design-system/tokens'
import { typographyStyle } from '@/design-system/typography'
import { CustomFonts } from '@/design-system/CustomFonts'
import { draftMode, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { LiveRefresh } from '@/editor/LiveRefresh'
import { imageSrc, siteOrigin } from '@/lib/urls'
import { rtlLocales, defaultLocale } from '@/lib/locales'
import { liveScriptSources } from '@/lib/csp'
import { Analytics, Announcement, MotionObserver } from '@/components/site/SiteChrome'

// The public site's root layout, for Live (src/app/(site), cached at the CDN) and for Preview,
// workspace previews and request-dependent Live pages (src/app/(draft), rendered per request).
// The header and footer are part of each page (PageFrame), which knows its own address.
export type SiteParams = Promise<{ view?: string; locale: string }>

export async function generateSiteMetadata({ params }: { params: SiteParams }) {
  enterSite(await params)
  const settings = await (await siteCMS()).findGlobal({ slug: 'site-settings' })
  const icon = settings.siteIcon && typeof settings.siteIcon === 'object' ? settings.siteIcon : null
  const verification = (settings as { verification?: { google?: string; bing?: string } })
    .verification
  const bing = verification?.bing || process.env.BING_SITE_VERIFICATION
  return {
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
  if (view !== 'workspace' && !(await siteSnapshot()))
    return (
      <html lang="en">
        <body>
          <CodePreviewBanner />
          <main
            id="main"
            style={{
              minHeight: '100vh',
              display: 'grid',
              placeContent: 'center',
              textAlign: 'center',
              padding: 32,
              background: '#fafafa',
              color: '#18181b',
              fontFamily: 'system-ui, sans-serif',
            }}
          >
            <h1>Coming soon</h1>
            <p>We’re preparing something new. Please check back soon.</p>
          </main>
        </body>
      </html>
    )
  const payload = await siteCMS()
  const [settings, theme, user, locale] = await Promise.all([
    payload.findGlobal({ slug: 'site-settings' }),
    payload.findGlobal({ slug: 'theme' }),
    previewUser(),
    siteLocale(),
  ])
  const announcement = settings.announcement
  const analytics = settings.analytics
  const tracking = view === 'live' && analytics?.provider && analytics.provider !== 'none'
  return (
    <html
      lang={locale === defaultLocale ? settings.language || locale : locale}
      dir={rtlLocales.includes(locale) ? 'rtl' : 'ltr'}
    >
      {/* A root layout (App Router), though outside src/app. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        {cached && (
          <meta
            httpEquiv="Content-Security-Policy"
            content={liveScriptSources({
              analytics: tracking ? analytics : null,
              turnstile: Boolean(process.env.TURNSTILE_SITE_KEY),
              development: process.env.NODE_ENV === 'development',
            })}
          />
        )}
      </head>
      <body className="site-typography" style={{ ...tokenStyle(theme), ...typographyStyle(theme) }}>
        <CustomFonts theme={theme} />
        <CodePreviewBanner />
        {view === 'preview' && (
          <aside className="notice">
            Site Preview — these changes are not Live. <a href="/admin">Return to editor</a>
          </aside>
        )}
        {user && <LiveRefresh serverURL={siteOrigin()} />}
        <a className="skip" href="#main">
          Skip to content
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
          <aside className="notice">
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
            consentMessage={settings.consent?.message}
            policyURL={settings.consent?.policyURL}
          />
        )}
      </body>
    </html>
  )
}
