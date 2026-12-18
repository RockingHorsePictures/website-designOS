import { createHash } from 'node:crypto'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { adminThemeScriptHashes, contentSecurityPolicy, makeNonce } from '../../src/lib/csp'
import { proxy } from '../../src/proxy'

const directive = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
    ?.split(' ')
    .slice(1) || []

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

  it('gives every page a fresh nonce a client cannot supply', () => {
    const forged = {
      'x-nonce': 'chosen',
      'content-security-policy': "script-src 'nonce-chosen'",
    }
    for (const path of ['/', '/about', '/preview/about', '/admin', '/editor/1']) {
      const response = proxy(new NextRequest(`http://localhost${path}`, { headers: forged }))
      const policy = response.headers.get('content-security-policy') || ''
      const nonce = response.headers.get('x-middleware-request-x-nonce')
      expect(nonce, path).toBeTruthy()
      expect(nonce).not.toBe('chosen')
      expect(directive(policy, 'script-src')).toContain(`'nonce-${nonce}'`)
      expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(policy)
    }
    // API routes keep next.config's baseline, and never pass on a client's nonce.
    const api = proxy(new NextRequest('http://localhost/api/pages', { headers: forged }))
    expect(api.headers.get('content-security-policy')).toBeNull()
    expect(api.headers.get('x-middleware-request-x-nonce')).toBeNull()
  })
})
