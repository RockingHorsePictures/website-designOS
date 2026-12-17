// Sitemaps as XML, split into pages for large sites. `/sitemap.xml` is a single list while the
// site fits one page, and an index of `/sitemap/<n>.xml` pages once it doesn't, so robots.txt and
// search consoles keep one address. Each page holds at most `sitemapPageSize` addresses, which
// keeps it far below the 50,000-address and 50 MB limits even with every language's alternates.
// Pure: used by the sitemap routes and tests.
export const sitemapPageSize = 10_000

export type SitemapEntry = {
  url: string
  lastModified?: string
  // Language code → address of the same page in that language (hreflang).
  languages?: Record<string, string>
  // Addresses of the images on the page (Google's image sitemap extension; at most 1,000).
  images?: string[]
}

const xml = (value: string) =>
  value.replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!,
  )
const lastmod = (value?: string) => {
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(date.valueOf()) ? `<lastmod>${date.toISOString()}</lastmod>` : ''
}

export const sitemapPageCount = (entries: number, size = sitemapPageSize) =>
  Math.max(1, Math.ceil(entries / size))
// Page `n` (from 1) of the entries; empty past the end.
export const sitemapPage = <T>(entries: T[], n: number, size = sitemapPageSize) =>
  Number.isInteger(n) && n >= 1 ? entries.slice((n - 1) * size, n * size) : []

export function urlset(entries: SitemapEntry[]) {
  const urls = entries
    .map(
      (e) =>
        `<url><loc>${xml(e.url)}</loc>${Object.entries(e.languages ?? {})
          .map(
            ([lang, href]) =>
              `<xhtml:link rel="alternate" hreflang="${xml(lang)}" href="${xml(href)}"/>`,
          )
          .join('')}${lastmod(e.lastModified)}${(e.images ?? [])
          .slice(0, 1000)
          .map((src) => `<image:image><image:loc>${xml(src)}</image:loc></image:image>`)
          .join('')}</url>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls}\n</urlset>\n`
}

export function sitemapIndex(pageURLs: string[]) {
  const pages = pageURLs.map((url) => `<sitemap><loc>${xml(url)}</loc></sitemap>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages}\n</sitemapindex>\n`
}
