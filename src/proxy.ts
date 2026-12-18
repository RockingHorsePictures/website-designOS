import { NextResponse, type NextRequest } from 'next/server'
import { contentSecurityPolicy, makeNonce } from './lib/csp'
import { defaultLocale, isLocale } from './lib/locales'
import { indexNowKey, indexNowKeyPath } from './lib/search/indexnow'
import { coverageFile, recordCoverage } from './lib/test-coverage'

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

// Where a request for the public site is rendered (src/app/(site) or src/app/(draft)), from its
// address and whether it depends on the visitor. Pure, so tests can cover every case.
export type SiteRoute =
  | { kind: 'api' }
  // `path`: served from this address instead (a language's copy of a root file).
  | { kind: 'pass'; locale: string; path?: string }
  | { kind: 'not-found' }
  | { kind: 'redirect'; to: string }
  | {
      kind: 'site'
      view: 'live' | 'preview' | 'workspace'
      locale: string
      rest: string
      // Rendered once and served to everyone from the cache (Live pages that ignore the request).
      cached: boolean
      target: string
    }
// Routes and files that keep their own addresses.
const ownAddress =
  /^\/(admin|api|editor|_next|_vercel|setup|connect-ai|preview-access|two-factor|og|\.well-known)(\/|$)/
const pagePassword = /^designos-page-/ // src/lib/page-access.ts
export function siteRoute(url: URL, cookieNames: string[]): SiteRoute {
  const path = url.pathname
  if (/^\/api(\/|$)/.test(path)) return { kind: 'api' }
  const workspace = path === '/workspace-preview' || path.startsWith('/workspace-preview/')
  const preview = path === '/preview' || path.startsWith('/preview/') || workspace
  let rest = preview
    ? path.slice((workspace ? '/workspace-preview' : '/preview').length) || '/'
    : path
  if (ownAddress.test(rest)) return preview ? { kind: 'not-found' } : { kind: 'pass', locale: '' }
  const first = rest.split('/')[1]
  let locale: string = defaultLocale
  if (isLocale(first)) {
    // The main language has no prefix: /en/about → /about.
    if (first === defaultLocale)
      return { kind: 'redirect', to: path.replace(`/${first}`, '') || '/' }
    locale = first
    rest = rest.slice(first.length + 1) || '/'
  }
  // Files at the root (robots.txt, sitemap.xml, llms.txt) are routes of their own; page slugs
  // never contain a dot. The blog feed is part of the site.
  // llms.txt and llms-full.txt exist in each published language: /fr/llms.txt is /llms.txt in
  // French (src/lib/llms-data.ts).
  if (!preview && locale !== defaultLocale && (rest === '/llms.txt' || rest === '/llms-full.txt'))
    return { kind: 'pass', locale, path: rest }
  if (!preview && rest !== '/blog/feed.xml' && /\.[^/]*$/.test(rest))
    return { kind: 'pass', locale }
  const view = workspace ? 'workspace' : preview ? 'preview' : 'live'
  const cached =
    view === 'live' &&
    rest !== '/search' &&
    rest !== '/blog/feed.xml' &&
    !url.searchParams.has('page') &&
    !cookieNames.some((name) => pagePassword.test(name))
  const base = cached ? `/site/${locale}` : `/draft/${view}/${locale}`
  return { kind: 'site', view, locale, rest, cached, target: base + (rest === '/' ? '' : rest) }
}

// Whether a release is Live, asked of /api/site-state. While nothing is Live, Live addresses get
// the Coming soon page with 503 (src/lib/coming-soon.ts). A Live site is checked again at most
// every 15 seconds per server; one that isn't, on every request (concurrent requests share one
// check), so the site appears the moment it is first published. If the check fails, pages are
// served as usual: the site layout shows Coming soon itself.
const liveCheck: { live: boolean; at: number; pending: Promise<boolean> | null } = {
  live: true,
  at: -Infinity,
  pending: null,
}
export const liveCheckInterval = 15_000
export async function liveSite(origin: string, load: typeof fetch = fetch, now = Date.now()) {
  if (liveCheck.live && now - liveCheck.at < liveCheckInterval) return true
  liveCheck.pending ??= load(new URL('/api/site-state', origin), {
    cache: 'no-store',
    signal: AbortSignal.timeout(1500),
  })
    .then(async (response) => {
      if (!response.ok) return liveCheck.live
      const body = (await response.json()) as { live?: unknown }
      return typeof body.live === 'boolean' ? body.live : liveCheck.live
    })
    .catch(() => liveCheck.live)
    .then((live) => {
      Object.assign(liveCheck, { live, at: now, pending: null })
      return live
    })
  return liveCheck.pending
}
export const resetLiveCheck = () =>
  Object.assign(liveCheck, { live: true, at: -Infinity, pending: null })

// Every page gets a Content Security Policy (src/lib/csp.ts). Pages rendered per request get a
// fresh script nonce: Next.js reads it from the request's policy header and adds it to its
// scripts, and server components read it from x-nonce. Cached Live pages get the nonce-free
// policy. A client can never supply either header.
export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.delete('x-nonce')
  headers.delete('content-security-policy')
  const path = request.nextUrl.pathname
  if (/^\/api(\/|$)/.test(path)) {
    const response = route(request, headers)
    recordRoute(request, response)
    return response
  }
  // The IndexNow key file, at the root so it covers the whole site (src/lib/search/indexnow.ts).
  const key = indexNowKey()
  if (key && path === indexNowKeyPath(key)) {
    const url = request.nextUrl.clone()
    url.pathname = '/api/indexnow-key'
    const response = NextResponse.rewrite(url)
    recordRoute(request, response)
    return response
  }
  if (staffArea.test(path) && !signInPage.test(path) && awaitingSecondStep(request)) {
    const url = request.nextUrl.clone()
    url.pathname = '/two-factor'
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`
    return NextResponse.redirect(url, 303)
  }
  const decision = siteRoute(
    request.nextUrl,
    request.cookies.getAll().map((c) => c.name),
  )
  const cached = decision.kind === 'site' && decision.cached
  const nonce = cached ? null : makeNonce()
  const policy = contentSecurityPolicy(nonce, {
    development: process.env.NODE_ENV === 'development',
    https: request.nextUrl.protocol === 'https:',
  })
  if (nonce) {
    headers.set('x-nonce', nonce)
    headers.set('content-security-policy', policy)
  }
  const response =
    decision.kind === 'site' &&
    decision.view === 'live' &&
    !(await liveSite(request.nextUrl.origin))
      ? NextResponse.rewrite(
          // In the language of the address (`/fr/…` reads in French).
          new URL(`/api/coming-soon?locale=${decision.locale}`, request.nextUrl),
        )
      : route(request, headers, decision)
  response.headers.set('Content-Security-Policy', policy)
  recordRoute(request, response)
  return response
}

// While tests record their coverage (src/lib/test-coverage.ts): the address of the route that
// serves this request, after any rewrite. Redirects and the proxy's own answers serve none.
function recordRoute(request: NextRequest, response: NextResponse) {
  if (!coverageFile()) return
  const rewrite = response.headers.get('x-middleware-rewrite')
  const path = rewrite
    ? new URL(rewrite, request.nextUrl).pathname
    : response.headers.get('x-middleware-next')
      ? request.nextUrl.pathname
      : null
  if (path) recordCoverage('route', `${request.method} ${path}`)
}

// Sets the content channel and language headers (always overwritten, so visitors cannot spoof
// them) and rewrites site pages to their route.
function route(
  request: NextRequest,
  headers: Headers,
  decision = siteRoute(
    request.nextUrl,
    request.cookies.getAll().map((c) => c.name),
  ),
) {
  const path = request.nextUrl.pathname
  const view =
    decision.kind === 'site' ? decision.view : path.startsWith('/editor/') ? 'workspace' : 'live'
  headers.set('x-designos-view', view)
  headers.delete('x-designos-locale')
  headers.delete('x-designos-path')
  // A Preview share link (/preview?share=…): keep the link in a cookie, so the pages and files
  // that follow carry it, and drop it from the address. It is checked on every request
  // (src/lib/site.ts, src/cms/access); an invalid or revoked one simply grants nothing.
  const share = request.nextUrl.searchParams.get('share')
  if (decision.kind === 'site' && decision.view === 'preview' && share) {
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
  if (decision.kind === 'not-found') return new NextResponse('Not found', { status: 404 })
  if (decision.kind === 'redirect') {
    const url = request.nextUrl.clone()
    url.pathname = decision.to
    return NextResponse.redirect(url, 308)
  }
  if (decision.kind !== 'site') {
    headers.set(
      'x-designos-locale',
      decision.kind === 'pass' && decision.locale ? decision.locale : defaultLocale,
    )
    if (decision.kind === 'pass' && decision.path) {
      const url = request.nextUrl.clone()
      url.pathname = decision.path
      return NextResponse.rewrite(url, { request: { headers } })
    }
    return NextResponse.next({ request: { headers } })
  }
  headers.set('x-designos-locale', decision.locale)
  headers.set('x-designos-path', decision.rest)
  const url = request.nextUrl.clone()
  url.pathname = decision.target
  const response = NextResponse.rewrite(url, { request: { headers } })
  if (decision.view !== 'live') {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    response.headers.set('Cache-Control', 'private, no-store')
  }
  return response
}
// Built-in font files (public/_fonts) need none of this: they are the same for every site view.
export const config = { matcher: ['/((?!_next/static|_next/image|_fonts/|favicon.ico).*)'] }
