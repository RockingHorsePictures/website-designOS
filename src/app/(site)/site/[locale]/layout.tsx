import { SiteLayout, generateSiteMetadata, generateSiteViewport } from '@/public-site/layout'

// Live: each address is rendered once and cached (at the CDN on Vercel) until the next publish,
// which refreshes every Live page (src/lib/releases.ts). These routes never read the request:
// src/proxy.ts sends anything that depends on it (Preview, search, later listing pages, page
// passwords) to src/app/(draft). Hourly regeneration is only a safety net.
// Fails loudly if anything on a cached page reads the request (cookies, headers, the query).
export const dynamic = 'error'
export const revalidate = 3600
export const generateStaticParams = () => []
export const generateMetadata = generateSiteMetadata
export const generateViewport = generateSiteViewport
export default SiteLayout
