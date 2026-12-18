import { createHash } from 'node:crypto'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  adminThemeScriptHashes,
  contentSecurityPolicy,
  liveScriptSources,
  makeNonce,
} from '../../src/lib/csp'
import { liveCheckInterval, liveSite, proxy, resetLiveCheck, siteRoute } from '../../src/proxy'

const directive = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
    ?.split(' ')
    .slice(1) || []

// The proxy asks the site whether a release is Live (Coming soon); here one always is.
beforeEach(() => {
  resetLiveCheck()
  vi.stubGlobal('fetch', async () => Response.json({ live: true }))
})
afterEach(() => vi.unstubAllGlobals())

describe('Coming soon', () => {
  const answer = (live: unknown, status = 200) =>
    vi.fn(async () => Response.json({ live }, { status }))
  it('sends Live addresses to the 503 page while nothing is Live', async () => {
    vi.stubGlobal('fetch', answer(false))
    // In the language of the address.
    for (const [path, locale] of [
      ['/', 'en'],
      ['/about', 'en'],
      ['/fr/blog', 'fr'],
    ]) {
      const response = await proxy(new NextRequest(`http://localhost${path}`))
      expect(response.headers.get('x-middleware-rewrite'), path).toBe(
        `http://localhost/api/coming-soon?locale=${locale}`,
      )
    }
    // Preview, admin, the API and files are unaffected.
    for (const path of ['/preview', '/admin', '/api/pages', '/robots.txt']) {
      const response = await proxy(new NextRequest(`http://localhost${path}`))
      expect(response.headers.get('x-middleware-rewrite') || '', path).not.toContain('coming-soon')
    }
  })
  it('asks at most every 15 seconds while Live, and serves pages if it cannot tell', async () => {
    const live = answer(true)
    expect(await liveSite('http://localhost', live, 0)).toBe(true)
    expect(await liveSite('http://localhost', live, 14_000)).toBe(true)
    expect(live).toHaveBeenCalledTimes(1)
    expect(await liveSite('http://localhost', live, 15_000)).toBe(true)
    expect(live).toHaveBeenCalledTimes(2)
    // Not Live yet: asked every time, so publishing shows the site at once.
    resetLiveCheck()
    const notYet = answer(false)
    expect(await liveSite('http://localhost', notYet, 0)).toBe(false)
    expect(await liveSite('http://localhost', notYet, 1)).toBe(false)
    expect(notYet).toHaveBeenCalledTimes(2)
    resetLiveCheck()
    for (const failing of [
      answer('yes'),
      answer(false, 500),
      vi.fn(async () => {
        throw new Error('unreachable')
      }),
    ])
      expect(await liveSite('http://localhost', failing as typeof fetch, 0)).toBe(true)
    // Concurrent requests share one check.
    resetLiveCheck()
    const shared = answer(true)
    await Promise.all([1, 2, 3].map(() => liveSite('http://localhost', shared, 0)))
    expect(shared).toHaveBeenCalledTimes(1)
    expect(liveCheckInterval).toBe(15_000)
  })
})

describe('where site requests are rendered', () => {
  const at = (path: string, cookies: string[] = []) =>
    siteRoute(new URL(`http://localhost${path}`), cookies)
  it('caches Live pages, in every language', () => {
    expect(at('/')).toMatchObject({ kind: 'site', cached: true, target: '/site/en' })
    expect(at('/about')).toMatchObject({ cached: true, target: '/site/en/about' })
    expect(at('/fr/about')).toMatchObject({
      cached: true,
      target: '/site/fr/about',
      rest: '/about',
    })
    expect(at('/blog/category/news')).toMatchObject({ target: '/site/en/blog/category/news' })
  })
  it('renders per request whatever depends on the visitor', () => {
    expect(at('/preview/about')).toMatchObject({ cached: false, target: '/draft/preview/en/about' })
    expect(at('/preview/fr')).toMatchObject({ target: '/draft/preview/fr' })
    expect(at('/workspace-preview/team')).toMatchObject({ target: '/draft/workspace/en/team' })
    expect(at('/search?q=x')).toMatchObject({ cached: false, target: '/draft/live/en/search' })
    expect(at('/blog?page=2')).toMatchObject({ cached: false, target: '/draft/live/en/blog' })
    expect(at('/blog/feed.xml')).toMatchObject({ target: '/draft/live/en/blog/feed.xml' })
    // A visitor who entered a page password (src/lib/page-access.ts).
    expect(at('/members', ['designos-page-4'])).toMatchObject({
      cached: false,
      target: '/draft/live/en/members',
    })
    expect(at('/members', ['other'])).toMatchObject({ cached: true })
  })
  it('leaves other routes and files alone, and the internal routes unreachable', () => {
    for (const path of ['/admin', '/editor/1', '/og', '/robots.txt', '/sitemap.xml', '/two-factor'])
      expect(at(path).kind, path).toBe('pass')
    expect(at('/api/pages').kind).toBe('api')
    expect(at('/preview/admin').kind).toBe('not-found')
    expect(at('/en/about')).toEqual({ kind: 'redirect', to: '/about' })
    // Addresses of the internal routes are ordinary page addresses to the proxy.
    expect(at('/draft/workspace/en/x')).toMatchObject({ target: '/site/en/draft/workspace/en/x' })
    expect(at('/site/en')).toMatchObject({ target: '/site/en/site/en' })
  })
})

describe('Content Security Policy', () => {
  it('runs only scripts with this request’s nonce', () => {
    const policy = contentSecurityPolicy('abc123', { https: true })
    const scripts = directive(policy, 'script-src')
    expect(scripts).toContain("'nonce-abc123'")
    expect(scripts).toContain("'strict-dynamic'")
    expect(scripts).not.toContain("'unsafe-inline'")
    expect(scripts).not.toContain("'unsafe-eval'")
    expect(directive(policy, 'object-src')).toEqual(["'none'"])
    expect(directive(policy, 'base-uri')).toEqual(["'self'"])
    expect(directive(policy, 'frame-ancestors')).toEqual(["'self'"])
    expect(policy).toContain('upgrade-insecure-requests')
    expect(contentSecurityPolicy('x')).not.toContain('upgrade-insecure-requests')
    expect(directive(contentSecurityPolicy('x', { development: true }), 'script-src')).toContain(
      "'unsafe-eval'",
    )
  })

  it('lists exactly the script hosts a Live page uses', () => {
    expect(liveScriptSources({})).toBe("script-src 'self'")
    expect(liveScriptSources({ turnstile: true, analytics: { provider: 'plausible' } })).toBe(
      "script-src 'self' https://challenges.cloudflare.com https://plausible.io",
    )
    expect(
      liveScriptSources({
        analytics: { provider: 'umami', scriptURL: 'https://stats.example.com/s.js' },
      }),
    ).toBe("script-src 'self' https://stats.example.com")
    // Only secure, well-formed addresses.
    for (const scriptURL of ['http://stats.example.com/s.js', 'not a url'])
      expect(liveScriptSources({ analytics: { provider: 'umami', scriptURL } })).toBe(
        "script-src 'self'",
      )
    const nonceFree = directive(contentSecurityPolicy(null, { https: true }), 'script-src')
    expect(nonceFree).not.toContain("'unsafe-inline'")
    expect(nonceFree).not.toContain("'strict-dynamic'")
  })

  it('makes a new, unguessable nonce each time', () => {
    const nonces = new Set(Array.from({ length: 100 }, makeNonce))
    expect(nonces.size).toBe(100)
    for (const nonce of nonces) expect(Buffer.from(nonce, 'base64')).toHaveLength(16)
  })

  it('allows exactly the inline theme script Payload’s admin renders', async () => {
    const { ResolveThemeOnClient } = (await import(
      '../../node_modules/@payloadcms/next/dist/layouts/Root/ResolveThemeOnClient.js' as string
    )) as { ResolveThemeOnClient: (props: { serverTheme: string }) => never }
    const hashes = ['light', 'dark'].map((serverTheme) => {
      const html = renderToStaticMarkup(createElement(ResolveThemeOnClient, { serverTheme }))
      // React renders exactly <script>…</script>; the hash covers what is between.
      const [open, close] = ['<script>', '</script>']
      expect(html.startsWith(open) && html.endsWith(close)).toBe(true)
      const body = html.slice(open.length, -close.length)
      return `'sha256-${createHash('sha256').update(body).digest('base64')}'`
    })
    expect(adminThemeScriptHashes).toEqual(hashes)
  })

  it('gives every page rendered per request a fresh nonce a client cannot supply', async () => {
    const forged = {
      'x-nonce': 'chosen',
      'content-security-policy': "script-src 'nonce-chosen'",
    }
    for (const path of ['/preview/about', '/admin', '/editor/1', '/search?q=x', '/blog?page=2']) {
      const response = await proxy(new NextRequest(`http://localhost${path}`, { headers: forged }))
      const policy = response.headers.get('content-security-policy') || ''
      const nonce = response.headers.get('x-middleware-request-x-nonce')
      expect(nonce, path).toBeTruthy()
      expect(nonce).not.toBe('chosen')
      expect(directive(policy, 'script-src')).toContain(`'nonce-${nonce}'`)
      expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(policy)
    }
    // Cached Live pages: no nonce at all, and never an inline script.
    for (const path of ['/', '/about', '/fr/about']) {
      const response = await proxy(new NextRequest(`http://localhost${path}`, { headers: forged }))
      const scripts = directive(response.headers.get('content-security-policy') || '', 'script-src')
      expect(scripts, path).toEqual(["'self'", 'https:'])
      expect(response.headers.get('x-middleware-request-x-nonce')).toBeNull()
      expect(response.headers.get('x-middleware-request-content-security-policy')).toBeNull()
    }
    // API routes keep next.config's baseline, and never pass on a client's nonce.
    const api = await proxy(new NextRequest('http://localhost/api/pages', { headers: forged }))
    expect(api.headers.get('content-security-policy')).toBeNull()
    expect(api.headers.get('x-middleware-request-x-nonce')).toBeNull()
  })
})
