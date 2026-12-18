// The page shown while no release is Live: before the first publish, and after unpublishing.
// Served with 503 and Retry-After (src/app/api/coming-soon), which tells search engines the site
// is temporarily unavailable, so pages that were indexed stay indexed. The site layout renders the
// same page when the proxy could not check (src/public-site/layout.tsx).
import { interfaceText } from './interface-text'
import { defaultLocale, isLocale, rtlLocales } from './locales'
import { comingSoonStyle } from './coming-soon-style'

const escapeHTML = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
export const comingSoonRetryAfter = 3600
export { comingSoonStyle }

const css = Object.entries(comingSoonStyle)
  .map(
    ([key, value]) =>
      `${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${typeof value === 'number' ? `${value}px` : value}`,
  )
  .join(';')

// Before the first publication there is no release, so the page uses the built-in phrases.
export function comingSoonHTML(locale: string) {
  const language = isLocale(locale) ? locale : defaultLocale
  const text = interfaceText(language)
  const heading = escapeHTML(text.comingSoon)
  const message = escapeHTML(text.comingSoonMessage)
  return `<!DOCTYPE html>
<html lang="${language}" dir="${rtlLocales.includes(language) ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${heading}</title>
</head>
<body style="margin:0">
<main id="main" style="${css}">
<h1>${heading}</h1>
<p>${message}</p>
</main>
</body>
</html>
`
}
