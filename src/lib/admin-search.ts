import type { CollectionSlug, GlobalSlug, Payload, TypedUser } from 'payload'
import { lexicalText } from './site-search'
import { plainText } from './markdown'

// Search across the site's content for the command palette (src/editor/CommandPalette.tsx): titles,
// text, rich text, page sections and settings, in the workspace (latest saved drafts), in one
// language. It reads as the person searching, so it finds only what they may open: contributors
// and reviewers never see enquiries, for example. Sites are small, so each collection is read whole
// (up to `perCollection` records) and matched here.
export const searchedCollections = [
  'pages',
  'posts',
  'services',
  'case-studies',
  'team-members',
  'clients',
  'blocks',
  'forms',
  'approved-facts',
  'categories',
  'redirects',
  'media',
  'form-submissions',
] as const satisfies readonly CollectionSlug[]
export const searchedGlobals = [
  'navigation',
  'site-settings',
] as const satisfies readonly GlobalSlug[]
const perCollection = 500
const maxResults = 30

// Keys whose strings are not content: identifiers, settings and record-keeping.
export const skipped = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'publishedAt',
  '_order',
  'visibility',
  '_status',
  'protection',
  'href',
  'url',
  'type',
  'layout',
  'mode',
  'style',
  'width',
  'height',
  'size',
  'provider',
  'videoId',
  'aspect',
  'align',
  'columns',
  'mediaPosition',
  'motion',
  'uploadDate',
  'mimeType',
  'filesize',
  'sizes',
  'focalX',
  'focalY',
  'thumbnailURL',
  'blockType',
  'blockName',
  'locale',
  'delivery',
  'questions',
  'ip',
])

export const isTimestamp = (value: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:/.test(value)

// The searchable text of a record: every content string, with rich text as plain words.
export function recordText(value: unknown, key = ''): string {
  if (skipped.has(key)) return ''
  // Timestamps are record-keeping, not content.
  if (typeof value === 'string') return isTimestamp(value) ? '' : plainText(value)
  if (Array.isArray(value)) return value.map((item) => recordText(item, key)).join(' ')
  if (value && typeof value === 'object') {
    // Rich text has a root node; a page composition has a root too, but its text is in content.
    const root = (value as { root?: { type?: unknown } }).root
    if (root?.type === 'root') return lexicalText(value)
    return Object.entries(value)
      .map(([k, item]) => recordText(item, k))
      .join(' ')
  }
  return ''
}

export const normalise = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

export function searchTerms(query: string) {
  return normalise(query)
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .slice(0, 8)
}

// A short extract around the first match, so people see why a record was found.
export function snippet(text: string, terms: string[], length = 140) {
  const clean = text.replace(/\s+/g, ' ').trim()
  const lower = normalise(clean)
  const at = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0))
  if (!Number.isFinite(at)) return clean.slice(0, length)
  const start = Math.max(0, at - 40)
  const piece = clean.slice(start, start + length).trim()
  return `${start > 0 ? '…' : ''}${piece}${start + length < clean.length ? '…' : ''}`
}

export type AdminHit = {
  kind: string
  title: string
  snippet: string
  href: string
  score: number
}

// Every term must appear; title matches weigh most.
export function scoreRecord(terms: string[], title: string, text: string) {
  const t = normalise(title)
  const body = normalise(text)
  let score = 0
  for (const term of terms) {
    const s = (t.includes(term) ? 6 : 0) + (body.includes(term) ? 1 : 0)
    if (!s) return 0
    score += s
  }
  return score + (t === terms.join(' ') ? 10 : 0)
}

export async function searchSite(
  payload: Payload,
  user: TypedUser,
  query: string,
  locale?: string,
): Promise<AdminHit[]> {
  const terms = searchTerms(query)
  if (!terms.length) return []
  const localeArg = locale && payload.config.localization ? { locale: locale as 'all' } : {}
  const suffix = locale ? `?locale=${encodeURIComponent(locale)}` : ''
  const collectionHits = await Promise.all(
    searchedCollections.map(async (slug) => {
      const collection = payload.collections[slug]
      if (!collection) return []
      const config = collection.config
      const result = await payload
        .find({
          collection: slug,
          user,
          overrideAccess: false,
          depth: 0,
          limit: perCollection,
          pagination: false,
          ...(config.versions?.drafts ? { draft: true } : {}),
          ...localeArg,
        })
        .catch(() => null)
      if (!result) return []
      const titleField = config.admin?.useAsTitle || 'id'
      const kind = String(
        (typeof config.labels?.singular === 'string' && config.labels.singular) || slug,
      )
      return result.docs.flatMap((doc): AdminHit[] => {
        const record = doc as unknown as Record<string, unknown>
        const title = String(record[titleField] || record.title || `#${record.id}`)
        const text = recordText(record)
        const score = scoreRecord(terms, title, text)
        if (!score) return []
        return [
          {
            kind,
            title,
            snippet: snippet(text, terms),
            href: `/admin/collections/${slug}/${record.id}${suffix}`,
            score,
          },
        ]
      })
    }),
  )
  const globalHits = await Promise.all(
    searchedGlobals.map(async (slug) => {
      const config = payload.globals.config.find((g) => g.slug === slug)
      if (!config) return []
      const doc = await payload
        .findGlobal({ slug, user, overrideAccess: false, depth: 0, ...localeArg })
        .catch(() => null)
      if (!doc) return []
      const title = String((typeof config.label === 'string' && config.label) || slug)
      const text = recordText(doc)
      const score = scoreRecord(terms, title, text)
      return score
        ? [
            {
              kind: 'Settings',
              title,
              snippet: snippet(text, terms),
              href: `/admin/globals/${slug}${suffix}`,
              score,
            },
          ]
        : []
    }),
  )
  return [...collectionHits.flat(), ...globalHits.flat()]
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, maxResults)
}
