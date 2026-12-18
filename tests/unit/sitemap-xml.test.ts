import { describe, expect, it } from 'vitest'
import {
  sitemapIndex,
  sitemapPage,
  sitemapPageCount,
  sitemapPageSize,
  urlset,
} from '@/lib/sitemap-xml'

describe('sitemaps', () => {
  it('lists each address with its language versions and date, escaped', () => {
    const xml = urlset([
      {
        url: 'https://example.com/a?x=1&y=2',
        lastModified: '2026-12-01T10:00:00.000Z',
        languages: { en: 'https://example.com/a', fr: 'https://example.com/fr/a' },
      },
      { url: 'https://example.com/b', lastModified: 'not a date' },
    ])
    expect(xml).toContain('<loc>https://example.com/a?x=1&amp;y=2</loc>')
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="fr" href="https://example.com/fr/a"/>',
    )
    expect(xml).toContain('<lastmod>2026-12-01T10:00:00.000Z</lastmod>')
    expect(xml).toContain('<url><loc>https://example.com/b</loc></url>')
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"')
    expect(urlset([])).not.toContain('<loc>')
  })
  it('splits large sites into pages of at most 10,000 addresses', () => {
    expect(sitemapPageSize).toBeLessThanOrEqual(50_000)
    expect(sitemapPageCount(0)).toBe(1)
    expect(sitemapPageCount(10_000)).toBe(1)
    expect(sitemapPageCount(10_001)).toBe(2)
    const entries = Array.from({ length: 25 }, (_, i) => i)
    expect(sitemapPage(entries, 1, 10)).toEqual(entries.slice(0, 10))
    expect(sitemapPage(entries, 3, 10)).toEqual([20, 21, 22, 23, 24])
    expect(sitemapPage(entries, 4, 10)).toEqual([])
    expect(sitemapPage(entries, 0, 10)).toEqual([])
    expect(sitemapPage(entries, 1.5, 10)).toEqual([])
  })
  it('indexes the pages', () => {
    const xml = sitemapIndex([
      'https://example.com/sitemap/1.xml',
      'https://example.com/sitemap/2.xml',
    ])
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(xml.match(/<sitemap><loc>/g)).toHaveLength(2)
  })
})
