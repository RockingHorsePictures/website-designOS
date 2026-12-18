'use client'
import Script from 'next/script'
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { SiteLink } from './SiteLink'
import { useText } from './InterfaceText'

const store = (key: string) => ({
  get: () => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set: (value: string) => {
    try {
      localStorage.setItem(key, value)
      window.dispatchEvent(new StorageEvent('storage', { key }))
    } catch {}
  },
})
const subscribe = (callback: () => void) => {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}

// Site-wide notice from Site Settings → Announcement bar. Dismissal is remembered per message.
export function Announcement({
  text,
  linkLabel,
  linkURL,
  dismissible,
}: {
  text: string
  linkLabel?: string | null
  linkURL?: string | null
  dismissible?: boolean | null
}) {
  const t = useText()
  const key = `designos-announcement:${text}`
  const s = store(key)
  const dismissed = useSyncExternalStore(
    subscribe,
    () => s.get() === '1',
    () => false,
  )
  if (dismissed) return null
  return (
    <aside className="announcement" aria-label={t('announcement')}>
      <p>
        {text} {linkLabel && linkURL && <SiteLink href={linkURL}>{linkLabel}</SiteLink>}
      </p>
      {dismissible && (
        <button type="button" onClick={() => s.set('1')} aria-label={t('dismissAnnouncement')}>
          ×
        </button>
      )}
    </aside>
  )
}

// Google's tag setup, from this bundle rather than an inline script, so cached Live pages need no
// nonce or hash for it (src/lib/csp.ts).
function GoogleTag({ id }: { id: string }) {
  useEffect(() => {
    const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void }
    w.dataLayer = w.dataLayer || []
    w.gtag = function gtag() {
      // gtag.js reads the arguments object itself, as Google's snippet pushes it.
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments)
    }
    w.gtag('js', new Date())
    w.gtag('config', id, { anonymize_ip: true })
  }, [id])
  return null
}

type AnalyticsConfig = {
  provider: 'vercel' | 'plausible' | 'fathom' | 'umami' | 'ga4'
  siteId?: string | null
  scriptURL?: string | null
  consentMessage?: string | null
  policyURL?: string | null
  // This request's script nonce (src/lib/csp.ts).
  nonce?: string
}
// Loads the chosen analytics script. Cookie-free providers load straight away; Google Analytics
// only loads after the visitor accepts, and the choice can be changed from the footer link.
export function Analytics(config: AnalyticsConfig) {
  const t = useText()
  const consent = store('designos-analytics-consent')
  const choice = useSyncExternalStore(subscribe, consent.get, () => 'pending')
  const needsConsent = config.provider === 'ga4'
  const allowed = !needsConsent || choice === 'granted'
  const id = config.siteId || ''
  return (
    <>
      {allowed && config.provider === 'vercel' && (
        <Script nonce={config.nonce} src="/_vercel/insights/script.js" defer />
      )}
      {allowed && config.provider === 'plausible' && id && (
        <Script
          nonce={config.nonce}
          src="https://plausible.io/js/script.js"
          data-domain={id}
          defer
        />
      )}
      {allowed && config.provider === 'fathom' && id && (
        <Script
          nonce={config.nonce}
          src="https://cdn.usefathom.com/script.js"
          data-site={id}
          defer
        />
      )}
      {allowed && config.provider === 'umami' && id && config.scriptURL && (
        <Script nonce={config.nonce} src={config.scriptURL} data-website-id={id} defer />
      )}
      {allowed && config.provider === 'ga4' && /^G-[A-Z0-9]+$/.test(id) && (
        <>
          <Script
            nonce={config.nonce}
            src={`https://www.googletagmanager.com/gtag/js?id=${id}`}
            async
          />
          <GoogleTag id={id} />
        </>
      )}
      {needsConsent && choice !== 'granted' && choice !== 'denied' && (
        <aside className="consent" role="dialog" aria-label={t('cookieChoices')} aria-live="polite">
          <p>
            {config.consentMessage}{' '}
            {config.policyURL && <SiteLink href={config.policyURL}>{t('privacyPolicy')}</SiteLink>}
          </p>
          <div>
            <button type="button" onClick={() => consent.set('granted')}>
              {t('acceptAll')}
            </button>
            <button type="button" onClick={() => consent.set('denied')}>
              {t('rejectAll')}
            </button>
          </div>
        </aside>
      )}
    </>
  )
}
export function CookieSettingsLink() {
  const t = useText()
  return (
    <button
      type="button"
      className="link-button"
      onClick={() => store('designos-analytics-consent').set('pending')}
    >
      {t('cookieSettings')}
    </button>
  )
}

// Reveals sections with a motion preset as they scroll into view. Without JavaScript, or with
// reduced motion, everything is simply visible.
export function MotionObserver() {
  const path = usePathname()
  // Before the browser paints (a layout effect, also after client navigation): sections already
  // on screen are shown as they are, and only those below the screen wait to animate in, so
  // nothing visible fades out and back in.
  useLayoutEffect(() => {
    const items = [...document.querySelectorAll<HTMLElement>('.motion:not(.is-in)')]
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !('IntersectionObserver' in window)
    ) {
      items.forEach((el) => el.classList.add('is-in'))
      return
    }
    const onScreen = (el: HTMLElement) => {
      const box = el.getBoundingClientRect()
      return box.top < window.innerHeight && box.bottom > 0
    }
    const waiting = items.filter((el) => {
      if (!onScreen(el)) return true
      el.classList.add('is-in')
      return false
    })
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in')
            observer.unobserve(entry.target)
          }
        }),
      { rootMargin: '0px 0px -10% 0px', threshold: 0.1 },
    )
    waiting.forEach((el) => observer.observe(el))
    document.documentElement.classList.add('motion-ready')
    return () => observer.disconnect()
  }, [path])
  return null
}
