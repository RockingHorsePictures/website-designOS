// The Content Security Policy for every page (website, preview, composer and admin). src/proxy.ts
// sets it; API routes and files keep the baseline policy in next.config.mjs.
//
// Pages rendered per request (Preview, the composer, the admin): scripts run only with this
// request's nonce. Next.js adds it to its own scripts, and <Script> components receive it from the
// server ('strict-dynamic' then trusts the scripts they load).
//
// Live pages are cached at the CDN, so they have no nonce (owner decision, Phase 5). They have no
// inline scripts either (next.config.mjs), so the header allows scripts only from files, never
// inline, and each page narrows that with a <meta> policy listing exactly the script hosts its
// release uses (liveScriptSources). Either way, an injected inline script never runs.

// Payload's admin adds one inline script without a nonce: it applies the browser's light or dark
// preference before the first paint. It has exactly two forms, allowed by hash.
// tests/unit/csp.test.ts recomputes them from Payload, so an update that changes the script fails.
export const adminThemeScriptHashes = [
  "'sha256-eW4XVtkvWTCtmjlnNAPE5rZMcNdfXCcVtmT7b4zs/SM='",
  "'sha256-Wpn52PxuRqAxJgqXOB4CKLW0V78wwImWVv9Ra2ZWQAw='",
]

const editorCDNs = ['https://cdn.jsdelivr.net', 'https://cdn.puck.run']

export function makeNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
}

// `nonce` null: a cached Live page (see above).
export function contentSecurityPolicy(
  nonce: string | null,
  { development = false, https = false }: { development?: boolean; https?: boolean } = {},
) {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      ...(nonce
        ? [`'nonce-${nonce}'`, "'strict-dynamic'", ...adminThemeScriptHashes]
        : // Narrowed per page by liveScriptSources.
          ['https:']),
      // React's development tools need eval; production never does.
      ...(development ? ["'unsafe-eval'"] : []),
    ],
    // Inline styles carry the site's theme tokens and are used throughout the admin. Styles cannot
    // run code; scripts are what the nonce protects. Monaco (the admin's JSON editor) loads its
    // styles and fonts from jsDelivr, and the page composer (Puck) its interface font.
    'style-src': ["'self'", "'unsafe-inline'", ...editorCDNs],
    'font-src': ["'self'", 'data:', ...editorCDNs],
    // Images, embeds and analytics connections can be any secure address an owner chooses (embed
    // sections, video posters, the chosen analytics provider).
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'media-src': ["'self'", 'blob:', 'https:'],
    'frame-src': ["'self'", 'https:'],
    'connect-src': ["'self'", 'https:', ...(development ? ['ws:'] : [])],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    // The admin's live preview shows the site in a frame; nobody else may frame it.
    'frame-ancestors': ["'self'"],
  }
  const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`)
  if (https) policy.push('upgrade-insecure-requests')
  return policy.join('; ')
}

// The script sources a Live page needs, for its <meta> policy: its own files, plus the analytics
// provider, script-slot hosts and spam check its release and deployment use. Browsers apply both this and the
// header's policy, so only these run.
export function liveScriptSources({
  analytics,
  turnstile,
  scriptHosts = [],
  development = false,
}: {
  analytics?: { provider?: string | null; scriptURL?: string | null } | null
  turnstile?: boolean
  // The administrators' allowlist for script slots (src/lib/site-scripts.ts), when any are used.
  scriptHosts?: string[]
  development?: boolean
}) {
  const sources = ["'self'", ...scriptHosts]
  if (turnstile) sources.push('https://challenges.cloudflare.com')
  const provider = analytics?.provider
  if (provider === 'plausible') sources.push('https://plausible.io')
  if (provider === 'fathom') sources.push('https://cdn.usefathom.com')
  if (provider === 'ga4')
    sources.push('https://www.googletagmanager.com', 'https://www.google-analytics.com')
  if (provider === 'umami' && analytics?.scriptURL) {
    try {
      const url = new URL(analytics.scriptURL)
      if (url.protocol === 'https:') sources.push(url.origin)
    } catch {}
  }
  if (development) sources.push("'unsafe-eval'")
  return `script-src ${sources.join(' ')}`
}
