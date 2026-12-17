import { sitemapEntries } from '@/public-site/sitemap'
import { sitemapIndex, sitemapPageCount, urlset } from '@/lib/sitemap-xml'
import { absoluteURL } from '@/lib/urls'
export const dynamic = 'force-dynamic'

// The sitemap robots.txt names: every address while they fit one page, else an index of pages.
export async function GET() {
  const entries = await sitemapEntries()
  const pages = sitemapPageCount(entries.length)
  const body =
    pages === 1
      ? urlset(entries)
      : sitemapIndex(Array.from({ length: pages }, (_, i) => absoluteURL(`/sitemap/${i + 1}.xml`)))
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
}
