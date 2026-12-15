import { NextResponse, type NextRequest } from 'next/server'
import { contentSecurityPolicy, makeNonce } from './lib/csp'
import { defaultLocale, isLocale } from './lib/locales'

const shareCookie = 'designos_preview_share' // src/lib/preview-access.ts
const secondStepCookie = 'designos-2fa' // src/lib/auth/two-factor.ts

const staffArea = /^\/(admin|editor|preview|workspace-preview|connect-ai)(\/|$)/
const signInPage = /^\/admin\/(login|logout|forgot|reset|verify|create-first-user)(\/|$)/

// Whether this browser holds a password session that has not completed the second sign-in step
// (src/lib/auth/two-factor.ts). This only routes the person to /two-factor: the CMS itself ignores
// such a session, whatever the cookies say.
export function awaitingSecondStep(request: NextRequest) {
  const token = request.cookies.get('payload-token')?.value
  if (!token) return false
  let sid: unknown
  try {
    sid = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sid
  } catch {
    return false
  }
  if (typeof sid !== 'string') return false
  return request.cookies.get(secondStepCookie)?.value.split('.')[0] !== sid
}

// Every page gets a fresh script nonce and the Content Security Policy that requires it
// (src/lib/csp.ts). Next.js reads the nonce from the request's policy header and adds it to its
// scripts; server components read it from x-nonce. A client can never supply either.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.delete('x-nonce')
  headers.delete('content-security-policy')
  const path = request.nextUrl.pathname
  if (/^\/api(\/|$)/.test(path)) return route(request, headers)
  if (staffArea.test(path) && !signInPage.test(path) && awaitingSecondStep(request)) {
    const url = request.nextUrl.clone()
    url.pathname = '/two-factor'
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`
    return NextResponse.redirect(url, 303)
  }
  const nonce = makeNonce()
  const policy = contentSecurityPolicy(nonce, {
    development: process.env.NODE_ENV === 'development',
    https: request.nextUrl.protocol === 'https:',
  })
  headers.set('x-nonce', nonce)
  headers.set('content-security-policy', policy)
  const response = route(request, headers)
  response.headers.set('Content-Security-Policy', policy)
  return response
}

// Resolves the content channel (/preview, /workspace-preview or Live) and the language prefix
// (/fr/…), then rewrites to the underlying route. Both headers are always overwritten, so
// visitors cannot spoof them.
function route(request: NextRequest, headers: Headers) {
  const path = request.nextUrl.pathname
  const workspace = path === '/workspace-preview' || path.startsWith('/workspace-preview/')
  const preview = path === '/preview' || path.startsWith('/preview/') || workspace
  headers.set(
    'x-designos-view',
    workspace
      ? 'workspace'
      : preview
        ? 'preview'
        : path.startsWith('/editor/')
          ? 'workspace'
          : 'live',
  )
  // A Preview share link (/preview?share=…): keep the link in a cookie, so the pages and files
  // that follow carry it, and drop it from the address. It is checked on every request
  // (src/lib/site.ts, src/cms/access); an invalid or revoked one simply grants nothing.
  const share = request.nextUrl.searchParams.get('share')
  if (preview && !workspace && share) {
    const url = request.nextUrl.clone()
    url.searchParams.delete('share')
    const response = NextResponse.redirect(url, 303)
    response.cookies.set(shareCookie, share.slice(0, 200), {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
      path: '/',
      maxAge: 31 * 86_400,
    })
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    return response
  }
  let rest = preview
    ? path.slice((workspace ? '/workspace-preview' : '/preview').length) || '/'
    : path
  if (/^\/(admin|api|editor|_next|setup|connect-ai|preview-access)(\/|$)/.test(rest)) {
    if (preview) return new NextResponse('Not found', { status: 404 })
    headers.set('x-designos-locale', defaultLocale)
    return NextResponse.next({ request: { headers } })
  }
  const first = rest.split('/')[1]
  let locale: string = defaultLocale
  if (isLocale(first)) {
    // The main language has no prefix: /en/about → /about.
    if (first === defaultLocale) {
      const url = request.nextUrl.clone()
      url.pathname = path.replace(`/${first}`, '') || '/'
      return NextResponse.redirect(url, 308)
    }
    locale = first
    rest = rest.slice(first.length + 1) || '/'
  }
  headers.set('x-designos-locale', locale)
  headers.set('x-designos-path', rest)
  if (preview || locale !== defaultLocale) {
    const url = request.nextUrl.clone()
    url.pathname = rest
    const response = NextResponse.rewrite(url, { request: { headers } })
    if (preview) {
      response.headers.set('X-Robots-Tag', 'noindex, nofollow')
      response.headers.set('Cache-Control', 'private, no-store')
    }
    return response
  }
  return NextResponse.next({ request: { headers } })
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
