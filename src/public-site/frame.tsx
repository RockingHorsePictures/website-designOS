import { siteCMS, siteView, siteLocale, siteLocales, siteText } from '@/lib/site'
import { siteLayout } from '@/site/layout'
import { DefaultFooter, DefaultHeader } from '@/components/site/SiteFrame'
import { localeLabel, localePath } from '@/lib/locales'
import { offersDark } from '@/design-system/tokens'
import { pageTransitionOf, type SiteChromeProps } from '@/lib/site-registry'
import { ViewTransition } from 'react'

// The site's header, footer and the regions around the main content: Design OS's unless
// src/site/layout.tsx replaces them. Each page renders it with its own address, so the language
// links lead to this page in each language without reading the request.
export async function PageFrame({ path, children }: { path: string; children: React.ReactNode }) {
  const payload = await siteCMS()
  const [settings, navigation, theme, view, locale, locales, { text }] = await Promise.all([
    payload.findGlobal({ slug: 'site-settings' }),
    payload.findGlobal({ slug: 'navigation' }),
    payload.findGlobal({ slug: 'theme' }),
    siteView(),
    siteLocale(),
    siteLocales(),
    siteText(),
  ])
  const channel = view === 'preview' ? '/preview' : view === 'workspace' ? '/workspace-preview' : ''
  const chrome: SiteChromeProps = {
    settings,
    navigation,
    locale,
    path,
    text,
    darkMode: offersDark(theme),
    languages: locales.map((code) => ({
      code,
      label: localeLabel(code),
      href: `${channel}${localePath(path, code)}` || '/',
      current: code === locale,
    })),
  }
  const Header = siteLayout.Header ?? DefaultHeader
  const Footer = siteLayout.Footer ?? DefaultFooter
  const { beforeMain: BeforeMain, afterMain: AfterMain } = siteLayout
  const transition = pageTransitionOf(siteLayout)
  const main = <main id="main">{children}</main>
  return (
    <>
      <Header {...chrome} />
      {BeforeMain && <BeforeMain {...chrome} />}
      {transition ? (
        // Keyed by page, so each navigation is an exit and an enter.
        <ViewTransition key={path} enter={transition} exit={transition} default="none">
          {main}
        </ViewTransition>
      ) : (
        main
      )}
      {AfterMain && <AfterMain {...chrome} />}
      <Footer {...chrome} />
    </>
  )
}
