'use client'
import Script from 'next/script'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { SiteLink } from './SiteLink'
import { useText } from './InterfaceText'
import {
  consentCategoriesOf,
  consentRecord,
  consentStorageKey,
  currentConsent,
  googleConsent,
  legacyConsentKey,
  parseConsent,
  type ConsentItem,
} from '@/lib/consent'
import type { ScriptCategory, SiteScript } from '@/lib/site-scripts'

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

// The visitor's cookie answer, shared by the banner, the analytics loader and the footer link.
// Before hydration (and on the server) it is unknown: no banner and no tracking, so cached pages
// carry neither and visitors who already answered never see the banner flash.
const unknown = '\u0000unknown'
const consentStore = store(consentStorageKey)
// For a site's own client components: `const { choice } = useConsent(items)`, then run a
// marketing script only when `choice?.marketing` (AI_SITE_CONTRACT.md, rule 17).
export function useConsent(items: ConsentItem[]) {
  const raw = useSyncExternalStore(subscribe, consentStore.get, () => unknown)
  const known = raw !== unknown
  return { known, choice: known ? currentConsent(parseConsent(raw), items) : null }
}
function saveConsent(items: ConsentItem[], choice: { analytics: boolean; marketing: boolean }) {
  try {
    localStorage.removeItem(legacyConsentKey)
  } catch {}
  consentStore.set(JSON.stringify(consentRecord(items, choice)))
}
// "Cookie settings" reopens the banner with the visitor's choices.
let reopened = false
const reopenListeners = new Set<() => void>()
const reopen = {
  subscribe: (callback: () => void) => {
    reopenListeners.add(callback)
    return () => {
      reopenListeners.delete(callback)
    }
  },
  get: () => reopened,
  set: (value: boolean) => {
    reopened = value
    reopenListeners.forEach((callback) => callback())
  },
}
// Google Analytics cookies are removed when the visitor withdraws consent.
function clearGoogleCookies() {
  const names = document.cookie
    .split(';')
    .map((c) => c.split('=')[0]!.trim())
    .filter((name) => /^(_ga|_gid|_gat)/.test(name))
  if (!names.length) return
  const parts = location.hostname.split('.')
  const domains = ['', ...parts.slice(0, -1).map((_, i) => '.' + parts.slice(i).join('.'))]
  for (const name of names)
    for (const domain of domains)
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain ? `; domain=${domain}` : ''}`
}
type Gtag = (...args: unknown[]) => void
const gtagOf = () => (window as unknown as { gtag?: Gtag }).gtag

// Google's tag setup, from this bundle rather than an inline script, so cached Live pages need no
// nonce or hash for it (src/lib/csp.ts). Consent Mode v2: every signal starts denied, then the
// visitor's answer is applied.
function GoogleTag({
  id,
  choice,
}: {
  id: string
  choice: { analytics: boolean; marketing: boolean }
}) {
  useEffect(() => {
    const w = window as unknown as { dataLayer?: unknown[]; gtag?: Gtag }
    w.dataLayer = w.dataLayer || []
    w.gtag = function gtag() {
      // gtag.js reads the arguments object itself, as Google's snippet pushes it.
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments)
    }
    w.gtag('consent', 'default', { ...googleConsent(null), wait_for_update: 500 })
    w.gtag('consent', 'update', googleConsent(choice))
    w.gtag('js', new Date())
    w.gtag('config', id, { anonymize_ip: true })
    // Set up once per page; later answers are applied by Analytics.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  return null
}

type AnalyticsConfig = {
  provider: 'vercel' | 'plausible' | 'fathom' | 'umami' | 'ga4'
  siteId?: string | null
  scriptURL?: string | null
  // The services that need consent (src/lib/consent.ts).
  consentItems: ConsentItem[]
  // This request's script nonce (src/lib/csp.ts).
  nonce?: string
}
// Loads the chosen analytics script. Cookie-free providers load straight away; Google Analytics
// only loads once the visitor allows analytics, and follows later changes of mind.
export function Analytics(config: AnalyticsConfig) {
  const { known, choice } = useConsent(config.consentItems)
  const needsConsent = config.provider === 'ga4'
  const allowed = !needsConsent || Boolean(choice?.analytics)
  const id = config.siteId || ''
  const answer = choice ? `${choice.analytics}:${choice.marketing}` : 'none'
  useEffect(() => {
    if (!known || !needsConsent) return
    gtagOf()?.('consent', 'update', googleConsent(choice))
    if (!choice?.analytics) clearGoogleCookies()
    // `answer` stands for `choice`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, needsConsent, answer])
  if (!known) return null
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
      {allowed && config.provider === 'ga4' && choice && /^G-[A-Z0-9]+$/.test(id) && (
        <>
          <Script
            nonce={config.nonce}
            src={`https://www.googletagmanager.com/gtag/js?id=${id}`}
            async
          />
          <GoogleTag id={id} choice={choice} />
        </>
      )}
    </>
  )
}

// The cookie banner: shown until the visitor has answered about every service on the site that
// needs consent. Accept all and Reject all carry equal weight; Choose opens a switch per category
// the site uses. Nothing that needs consent runs until they answer.
export function ConsentBanner({
  items,
  message,
  policyURL,
}: {
  items: ConsentItem[]
  message?: string | null
  policyURL?: string | null
}) {
  const { known, choice } = useConsent(items)
  const reopenedNow = useSyncExternalStore(reopen.subscribe, reopen.get, () => false)
  if (!known || !items.length || (choice && !reopenedNow)) return null
  return (
    <ConsentDialog
      // A fresh dialog (and fresh switches) each time it opens.
      key={reopenedNow ? 'reopened' : 'first'}
      items={items}
      message={message}
      policyURL={policyURL}
      initial={choice}
      choosing={reopenedNow}
    />
  )
}
function ConsentDialog({
  items,
  message,
  policyURL,
  initial,
  choosing: startChoosing,
}: {
  items: ConsentItem[]
  message?: string | null
  policyURL?: string | null
  initial: { analytics: boolean; marketing: boolean } | null
  choosing: boolean
}) {
  const t = useText()
  const [choosing, setChoosing] = useState(startChoosing)
  const [draft, setDraft] = useState({
    analytics: initial?.analytics ?? false,
    marketing: initial?.marketing ?? false,
  })
  const answer = (choice: { analytics: boolean; marketing: boolean }) => {
    saveConsent(items, choice)
    reopen.set(false)
  }
  const used = consentCategoriesOf(items)
  return (
    <aside className="consent" role="dialog" aria-label={t('cookieChoices')}>
      <p>
        {message} {policyURL && <SiteLink href={policyURL}>{t('privacyPolicy')}</SiteLink>}
      </p>
      {choosing && (
        <fieldset className="consent-choices" aria-label={t('cookieChoices')}>
          <label>
            <input type="checkbox" checked disabled />
            <span>
              <strong>{t('necessary')}</strong> {t('necessaryHelp')}
            </span>
          </label>
          {used.map((category) => (
            <label key={category}>
              <input
                type="checkbox"
                checked={draft[category]}
                onChange={(e) => setDraft({ ...draft, [category]: e.target.checked })}
              />
              <span>
                <strong>{t(category)}</strong> {t(`${category}Help`)}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="consent-actions">
        <button type="button" onClick={() => answer({ analytics: true, marketing: true })}>
          {t('acceptAll')}
        </button>
        <button type="button" onClick={() => answer({ analytics: false, marketing: false })}>
          {t('rejectAll')}
        </button>
        {choosing ? (
          <button type="button" onClick={() => answer(draft)}>
            {t('saveChoices')}
          </button>
        ) : (
          <button type="button" onClick={() => setChoosing(true)}>
            {t('chooseCookies')}
          </button>
        )}
      </div>
    </aside>
  )
}
// Script slots (src/lib/site-scripts.ts): each loads, as a file with this request's nonce, once
// the visitor allows its category (Necessary ones straight away). A script cannot be unloaded, so
// withdrawing a category whose scripts ran reloads the page without them.
export function SiteScripts({
  scripts,
  items,
  nonce,
}: {
  scripts: SiteScript[]
  items: ConsentItem[]
  nonce?: string
}) {
  const { known, choice } = useConsent(items)
  const ran = useRef(new Set<ScriptCategory>())
  const allowed = (category: ScriptCategory) =>
    category === 'necessary' || Boolean(choice?.[category])
  const answer = choice ? `${choice.analytics}:${choice.marketing}` : 'none'
  useEffect(() => {
    if (!known) return
    if ([...ran.current].some((category) => !allowed(category))) {
      location.reload()
      return
    }
    for (const s of scripts) if (allowed(s.category)) ran.current.add(s.category)
    // `answer` stands for `choice`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, answer, scripts])
  if (!known) return null
  return (
    <>
      {scripts
        .filter((s) => allowed(s.category))
        .map((s) => (
          <Script key={s.src} src={s.src} strategy={s.strategy} nonce={nonce} />
        ))}
    </>
  )
}

export function CookieSettingsLink() {
  const t = useText()
  return (
    <button type="button" className="link-button" onClick={() => reopen.set(true)}>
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
    // "One part after another": number the parts that appear in turn. A section marks its own
    // with data-motion-item; otherwise they are the children of the section's outer element.
    for (const el of items.filter((item) => item.dataset.motion === 'stagger')) {
      const marked = el.querySelectorAll<HTMLElement>('[data-motion-item]')
      const parts = marked.length
        ? [...marked]
        : ([...(el.firstElementChild?.children ?? [])] as HTMLElement[])
      parts.forEach((part, index) => {
        part.setAttribute('data-motion-item', '')
        part.style.setProperty('--motion-index', String(Math.min(index, 8)))
      })
    }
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
