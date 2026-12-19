import { existsSync, readFileSync } from 'node:fs'
import './src/lib/env-defaults.mjs'
import { withPayload } from '@payloadcms/next/withPayload'

export default withPayload({
  reactStrictMode: true,
  // Pages without inline scripts, so Live pages can be cached at the CDN under a strict policy
  // that needs no per-request nonce (docs/ARCHITECTURE.md, "Content Security Policy"):
  //   sri: every Next.js script carries an integrity hash computed at build time.
  //   externalBrowserRuntime: React's and Next.js's page data arrive as <template> elements read
  //     by a script file, instead of inline scripts. This selects React's experimental channel for
  //     the app directory; the whole end-to-end suite runs against it.
  experimental: { sri: { algorithm: 'sha256' }, externalBrowserRuntime: true },
  // One copy of Payload for every server bundle. Bundled, the experimental channel splits it
  // between layers, and an error or request marker made by one copy is not recognised by the other.
  serverExternalPackages: ['payload'],
  poweredByHeader: false,
  // Whether this deployment's repository has the updates workflow (Overview): 'on' when it can
  // install from the Update button (it has the install job), 'old' for an earlier copy, else ''.
  env: {
    DESIGNOS_UPDATE_WORKFLOW: !existsSync('.github/workflows/designos-update.yml')
      ? ''
      : readFileSync('.github/workflows/designos-update.yml', 'utf8').includes(
            'scripts/install-update.mjs',
          )
        ? 'on'
        : 'old',
  },
  images: {
    // AVIF where the browser takes it (about a fifth smaller than WebP), else WebP.
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [{ protocol: 'https', hostname: '*.public.blob.vercel-storage.com' }],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
          // HSTS preload is the owner's choice (HSTS_PRELOAD=true, docs/DEPLOY.md): once the
          // domain is on browsers' preload lists, every subdomain must use HTTPS.
          ...(process.env.SITE_ENV === 'production'
            ? [
                {
                  key: 'Strict-Transport-Security',
                  value: `max-age=63072000; includeSubDomains${process.env.HSTS_PRELOAD === 'true' ? '; preload' : ''}`,
                },
              ]
            : []),
          ...(process.env.SITE_ENV !== 'production'
            ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
            : []),
        ],
      },
      // Pages get the full, nonce-based policy from src/proxy.ts (src/lib/csp.ts). API responses
      // and files keep this baseline (Payload adds a stricter one to uploaded files).
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      // Built-in font files sit in a folder named for their package version
      // (scripts/copy-fonts.mjs), so a file at one address never changes.
      {
        source: '/_fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ]
  },
})
