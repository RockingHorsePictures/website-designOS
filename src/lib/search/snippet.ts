import { contentPath, type ContentCollection } from '../urls'

// How a page appears in search results. metadataFor (./metadata.ts) and the admin's preview
// (src/editor/SearchPreview.tsx) both use these, so the preview shows what search engines get.

export function searchTitle({
  seoTitle,
  title,
  slug,
  collection,
  company,
}: {
  seoTitle?: string | null
  title?: string | null
  slug?: string | null
  collection: ContentCollection
  company?: string | null
}) {
  if (seoTitle?.trim()) return seoTitle.trim()
  if (collection === 'pages' && slug === 'home') return company || title || ''
  return [title, company].filter(Boolean).join(' | ')
}

export function searchDescription({
  seoDescription,
  summary,
  siteDescription,
  locked = false,
}: {
  seoDescription?: string | null
  summary?: string | null
  siteDescription?: string | null
  locked?: boolean
}) {
  if (locked) return 'This page is password protected.'
  return seoDescription?.trim() || summary?.trim() || siteDescription?.trim() || ''
}

// Search results show about 60 characters of a title and 160 of a description.
export const searchLengths = {
  title: { min: 30, max: 60 },
  description: { min: 120, max: 160 },
} as const

export type LengthTone = 'empty' | 'short' | 'good' | 'long'
export function lengthAdvice(kind: keyof typeof searchLengths, text: string | null | undefined) {
  const length = (text || '').trim().length
  const { min, max } = searchLengths[kind]
  const tone: LengthTone =
    length === 0 ? 'empty' : length < min ? 'short' : length > max ? 'long' : 'good'
  const aim = `aim for ${min}–${max}`
  const label =
    tone === 'empty'
      ? `Empty: the default below is used (${aim} characters).`
      : `${length} characters · ${
          tone === 'good'
            ? 'a good length'
            : tone === 'short'
              ? `short, ${aim}`
              : `long: results cut it at about ${max}`
        }`
  return { length, tone, label }
}

// Shortened the way results shorten it: at a word, with an ellipsis.
export function clip(text: string, max: number) {
  if (text.length <= max) return text
  // A space at max means the word before it fits whole.
  const space = text.slice(0, max).lastIndexOf(' ')
  const cut = space > max * 0.6 ? text.slice(0, space) : text.slice(0, max - 1)
  return `${cut.replace(/[\s,;:.–—-]+$/, '')}…`
}

// The address as results show it: host › path › parts.
export function displayURL(origin: string, collection: ContentCollection, slug: string | null) {
  const host = new URL(origin).host
  const path = slug ? contentPath(collection, slug) : ''
  const parts = path.split('/').filter(Boolean)
  return [host, ...parts].join(' › ')
}
