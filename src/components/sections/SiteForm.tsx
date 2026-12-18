'use client'
import Script from 'next/script'
import { usePathname, useRouter } from 'next/navigation'
import { prefixed } from '@/lib/locales'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { PublicForm } from '@/lib/form-definitions'
import { useText } from '@/components/site/InterfaceText'

// Cloudflare Turnstile's explicit API (https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/).
type Turnstile = {
  render: (container: HTMLElement, options: { sitekey: string }) => string | undefined
  reset: (widget: string) => void
  remove: (widget: string) => void
}
const turnstile = () => (window as unknown as { turnstile?: Turnstile }).turnstile
const turnstileScript = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

const noSubscription = () => () => {}
// After a no-JavaScript submission the route redirects back with ?sent=contact.
const redirectedAfterSending = () =>
  new URLSearchParams(window.location.search).get('sent') === 'contact'
// After a failed no-JavaScript submission the route returns with ?form_error=….
const returnedError = () => new URLSearchParams(window.location.search).get('form_error')

// Renders a Contact or Form-builder form. Works without JavaScript (a normal POST that redirects
// back); with JavaScript it submits in place. The hidden "website" field is a spam trap and
// `started` lets the server reject instant bot posts. Turnstile appears when configured: rendered
// by this component (not found by Cloudflare's script as the page loads), so it also appears on
// forms reached by client navigation, and a new challenge replaces a used one after a failed send.
export function SiteForm({
  form,
  disabled,
  pagePath = '/',
  locale,
  turnstileSiteKey,
  nonce,
}: {
  form: PublicForm
  disabled?: boolean
  pagePath?: string
  locale?: string
  turnstileSiteKey?: string | null
  nonce?: string | null
}) {
  const uid = useId()
  const router = useRouter()
  // The address the visitor is on, including any /preview or language prefix.
  const visible = usePathname() || pagePath
  const serverError = useSyncExternalStore(noSubscription, returnedError, () => null)
  const t = useText()
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')
  const started = useRef(0)
  useEffect(() => {
    started.current = Date.now()
  }, [])
  const challenge = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  // Cloudflare's script (about 30 KB) loads when the form comes near the screen or a field gets
  // focus, not with the page: most visitors never reach a form low on a page.
  const box = useRef<HTMLFormElement>(null)
  const [wanted, setWanted] = useState(false)
  useEffect(() => {
    const element = box.current
    if (!element || wanted || !turnstileSiteKey || disabled) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setWanted(true)
      },
      { rootMargin: '400px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [wanted, turnstileSiteKey, disabled])
  // Set when Cloudflare's script has run, now or on an earlier page.
  const [turnstileReady, setTurnstileReady] = useState(false)
  useEffect(() => {
    const api = turnstile()
    if (!turnstileReady || !api || !challenge.current || !turnstileSiteKey || disabled) return
    const id = api.render(challenge.current, { sitekey: turnstileSiteKey }) ?? null
    widget.current = id
    return () => {
      if (id) api.remove(id)
      widget.current = null
    }
  }, [turnstileReady, turnstileSiteKey, disabled])
  const redirected = useSyncExternalStore(noSubscription, redirectedAfterSending, () => false)
  const action = `/api/forms/${form.id}`
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled) return
    setState('sending')
    try {
      const body = new FormData(event.currentTarget)
      body.set('started', String(started.current))
      const res = await fetch(action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body,
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(result.error || t('notSent'))
      if (result.redirect) router.push(prefixed(result.redirect, window.location.pathname))
      else setState('sent')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('notSent'))
      setState('error')
      // A challenge answer is accepted once: the next attempt needs a new one.
      if (widget.current) turnstile()?.reset(widget.current)
    }
  }
  if (state === 'sent' || redirected)
    return (
      <p role="status" className="form-status form-sent">
        {form.successMessage}
      </p>
    )
  return (
    <form
      ref={box}
      className="site-form"
      method="post"
      action={action}
      onSubmit={submit}
      onFocus={() => setWanted(true)}
      noValidate={false}
    >
      <input type="hidden" name="page" value={visible} />
      {locale && <input type="hidden" name="locale" value={locale} />}
      <p className="trap" aria-hidden="true">
        <label>
          {t('trapLabel')}
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </p>
      <div className="form-fields">
        {form.fields.map((field) => {
          const id = `${uid}-${field.name}`
          const help = field.help ? `${id}-help` : undefined
          const common = {
            id,
            name: field.name,
            required: Boolean(field.required),
            'aria-describedby': help,
          }
          const autoComplete =
            field.name === 'name'
              ? 'name'
              : field.type === 'email'
                ? 'email'
                : field.type === 'tel'
                  ? 'tel'
                  : undefined
          return (
            <p
              key={field.name}
              className={`field field-${field.type} width-${field.width || 'full'}`}
            >
              {field.type === 'checkbox' ? (
                <label htmlFor={id} className="checkbox">
                  <input type="checkbox" {...common} />
                  {field.label}
                </label>
              ) : (
                <>
                  <label htmlFor={id}>
                    {field.label}
                    {field.required ? null : <span className="optional"> {t('optional')}</span>}
                  </label>
                  {field.type === 'textarea' ? (
                    <textarea
                      {...common}
                      rows={6}
                      maxLength={5000}
                      placeholder={field.placeholder || undefined}
                    />
                  ) : field.type === 'select' ? (
                    <select {...common} defaultValue="">
                      <option value="" disabled>
                        {field.placeholder || t('choose')}
                      </option>
                      {(field.options || []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      {...common}
                      type={field.type}
                      autoComplete={autoComplete}
                      placeholder={field.placeholder || undefined}
                    />
                  )}
                </>
              )}
              {help && (
                <small id={help} className="help">
                  {field.help}
                </small>
              )}
            </p>
          )
        })}
      </div>
      {turnstileSiteKey && !disabled && (
        <>
          {wanted && (
            <Script
              src={turnstileScript}
              nonce={nonce || undefined}
              // Both: a second form whose script joins a load already under way gets only onLoad
              // from next/script, and one mounted after the load gets only onReady. With onReady
              // alone, the second form on a page never showed its challenge and couldn't send.
              onLoad={() => setTurnstileReady(true)}
              onReady={() => setTurnstileReady(true)}
            />
          )}
          <div ref={challenge} className="form-challenge" />
        </>
      )}
      {state !== 'error' && serverError && (
        <p role="alert" className="form-status">
          {serverError.slice(0, 200)}
        </p>
      )}
      {state === 'error' && (
        <p role="alert" className="form-status">
          {error}
        </p>
      )}
      <button type="submit" disabled={disabled || state === 'sending'}>
        {state === 'sending' ? t('sending') : form.submitLabel}
      </button>
      {disabled && <p className="form-status">The form is disabled in the composer.</p>}
    </form>
  )
}
// Kept for sites that import the original component.
export { SiteForm as ContactForm }
