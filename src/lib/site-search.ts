import { plainText } from './markdown'
import { shownAt } from './schedule'
import { contentCollections, type ContentCollection } from './urls'
import {
  buildSearchIndex,
  searchIndex,
  snippet,
  type SearchIndex,
  type SnippetPart,
} from './search-index'
import type { TextKey } from './interface-text/english'
import { docPath } from './page-paths'

// Plain text from a Lexical rich-text value.
export function lexicalText(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const node = value as { text?: string; children?: unknown[]; root?: unknown }
  if (node.root) return lexicalText(node.root)
  const own = typeof node.text === 'string' ? node.text : ''
  const children = Array.isArray(node.children) ? node.children.map(lexicalText).join(' ') : ''
  return `${own} ${children}`.trim()
}
// Visible text from a page composition (headings, text fields and item lists).
export function compositionText(value: unknown, now = Date.now()): string {
  const out: string[] = []
  const visit = (v: unknown, key = '') => {
    if (typeof v === 'string') {
      if (
        ![
          'id',
          'href',
          'url',
          'type',
          'layout',
          'mode',
          'style',
          'width',
          'size',
          'provider',
          'videoId',
          'aspect',
          'align',
          'columns',
          'mediaPosition',
          'motion',
          'uploadDate',
        ].includes(key)
      )
        out.push(plainText(v))
    } else if (Array.isArray(v)) v.forEach((item) => visit(item, key))
    else if (v && typeof v === 'object') {
      // A section outside its schedule isn't on the page, so its words aren't either.
      if (!shownAt(v, now)) return
      for (const [k, item] of Object.entries(v)) if (k !== 'schedule') visit(item, k)
    }
  }
  visit((value as { content?: unknown })?.content)
  return out.join(' ')
}
// Everything a visitor reads on a record beyond its title and summary.
export function searchText(doc: Record<string, unknown>): string {
  return [
    compositionText(doc.composition),
    lexicalText(doc.body),
    lexicalText(doc.narrative),
    lexicalText(doc.description),
    String(doc.results || ''),
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}
export type SearchHit = {
  title: string
  path: string
  summary: string
  kind: TextKey
  // Words around the first match in the text, matches marked; null when only the title or
  // summary matched.
  snippet: SnippetPart[] | null
}
// The interface phrase above each result (src/lib/interface-text).
const kinds: Record<ContentCollection, TextKey> = {
  pages: 'kindPage',
  services: 'kindService',
  'case-studies': 'kindCaseStudy',
  posts: 'kindPost',
}
type Body = { collections: Partial<Record<string, Record<string, unknown>[]>> }
const entriesOf = (body: Body) =>
  contentCollections.flatMap((collection) =>
    (body.collections[collection] || []).map((doc) => ({ collection, doc })),
  )
// A release body's search index: the one saved with the release, or (releases made before
// search indexes) built once per body and kept while the body is.
const built = new WeakMap<object, SearchIndex>()
export function bodySearchIndex(body: Body & { search?: SearchIndex }, lang: string) {
  if (body.search?.v === 1) return body.search
  let index = built.get(body)
  if (!index) built.set(body, (index = buildSearchIndex(entriesOf(body), lang, searchText)))
  return index
}
export const releaseSearchIndex = (body: Body, lang: string) =>
  buildSearchIndex(entriesOf(body), lang, searchText)

// Results for a query, best first: every word must match (exactly, by its stem, as the start of a
// longer word, or with a typo); title matches weigh most, then the summary, then the text.
export function searchSite(index: SearchIndex, body: Body, query: string): SearchHit[] {
  const { matches, matched } = searchIndex(index, query)
  const hits: SearchHit[] = []
  for (const { collection, id } of matches) {
    const doc = (body.collections[collection] || []).find((d) => String(d.id) === id)
    if (!doc) continue
    hits.push({
      title: String(doc.title),
      path: docPath(collection, doc),
      summary: String(doc.summary || ''),
      kind: kinds[collection],
      snippet: snippet(searchText(doc).slice(0, 20_000), matched, index.lang),
    })
  }
  return hits
}
// Search records that aren't in a release (the signed-in workspace, tests).
export function searchDocuments(
  query: string,
  docs: { collection: ContentCollection; doc: Record<string, unknown> }[],
  lang = 'en',
): SearchHit[] {
  const body: Body = { collections: {} }
  for (const { collection, doc } of docs) (body.collections[collection] ||= []).push(doc)
  return searchSite(buildSearchIndex(docs, lang, searchText), body, query)
}
