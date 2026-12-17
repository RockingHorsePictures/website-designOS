import { SiteLayout, generateSiteMetadata, generateSiteViewport } from '@/public-site/layout'

// Rendered per request: Preview, workspace previews, and Live pages that depend on the request
// (search, later listing pages, password-protected pages for visitors who entered a password).
// src/proxy.ts rewrites to these routes; see src/app/(site) for cached Live pages.
export const dynamic = 'force-dynamic'
export const generateMetadata = generateSiteMetadata
export const generateViewport = generateSiteViewport
export default SiteLayout
