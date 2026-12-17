import type { SiteLayout } from '../lib/site-registry'

// Replaces parts of the public site's frame. Each is optional; Design OS's own is used otherwise.
//   Header, Footer:          the site header and footer (they receive settings and navigation)
//   beforeMain, afterMain:   extra regions around every page's main content
//   pageTransition:          'fade', 'rise' or your own class: how pages change (off by default)
// Components here render on the server; see docs/SECTIONS.md, "A site's own layout".
export const siteLayout: SiteLayout = {}
