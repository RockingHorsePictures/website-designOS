import { sitemapEntries } from '@/public-site/sitemap'
import { sitemapPage, sitemapPageCount, urlset } from '@/lib/sitemap-xml'
export const dynamic = 'force-dynamic'

// One page of a large site's sitemap: /sitemap/1.xml, /sitemap/2.xml… (listed by /sitemap.xml).
export async function GET(_request: Request, { params }: { params: Promise<{ page: string }> }) {
  const match = /^([1-9]\d{0,5})\.xml$/.exec((await params).page)
  const entries = await sitemapEntries()
  const n = match ? Number(match[1]) : 0
  if (!n || n > sitemapPageCount(entries.length)) return new Response('Not found', { status: 404 })
  return new Response(urlset(sitemapPage(entries, n)), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  })
}
