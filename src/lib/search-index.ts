// Site search, built once per release (src/lib/releases.ts) and read by /search. Each language's
// release body carries an index of its searchable records: which records (collection and ID) and
// an inverted index of stemmed terms, weighted by where they appear (title 6, summary 3, body 1).
// Titles, addresses and snippets come from the release's own records when someone searches, so
// the index never repeats the content. Queries need every term; each matches exactly, by prefix
// or with a typo. Releases made before the index, and the signed-in workspace, build it on the
// fly. Pure: used by the site and tests.
import type { ContentCollection } from './urls'

export type SearchIndex = {
  v: 1
  lang: string
  docs: [ContentCollection, string][]
  // Term → [document, weight, document, weight, …].
  terms: Record<string, number[]>
}
export type SnippetPart = { text: string; mark: boolean }
export type IndexMatch = { collection: ContentCollection; id: string; score: number }

const weights = { title: 6, summary: 3, body: 1 } as const

// Lowercase, without accents.
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
// Letters with their combining marks (Hindi vowel signs, Arabic vowels) and numbers.
const wordPattern = /[\p{L}\p{M}\p{N}]+/gu
// Chinese and Japanese are written without spaces: a run of their characters is indexed as
// overlapping pairs, so a two-character query finds any word containing it.
const unspaced = /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\u30fc]+$/u

// A light stemmer: English plurals and verb endings, and plurals in the Romance languages.
// Other languages rely on prefix and typo matching, which also cover most inflections.
export function stem(word: string, lang = 'en'): string {
  const base = lang.slice(0, 2)
  if (word.length < 4 || /^\d+$/.test(word)) return word
  if (base === 'en') {
    if (/ies$/.test(word) && word.length > 4) return word.slice(0, -3) + 'y'
    if (/(sses|xes|ches|shes|zes)$/.test(word)) return word.slice(0, -2)
    if (/[^su]s$/.test(word)) return word.slice(0, -1)
    if (/ing$/.test(word) && word.length > 5) return undouble(word.slice(0, -3))
    if (/ed$/.test(word) && word.length > 5) return undouble(word.slice(0, -2))
    return word
  }
  if (['fr', 'es', 'pt', 'it', 'ca'].includes(base)) {
    if (/es$/.test(word) && word.length > 5) return word.slice(0, -2)
    if (/[^s]s$/.test(word)) return word.slice(0, -1)
  }
  return word
}
const undouble = (w: string) =>
  /([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss|zz)$/.test(w) ? w.slice(0, -1) : w

export const terms = (text: string, lang: string) =>
  (fold(text).match(wordPattern) ?? []).flatMap((w) => {
    if (unspaced.test(w)) {
      const chars = [...w]
      return chars.length < 2 ? chars : chars.slice(1).map((c, i) => chars[i] + c)
    }
    return w.length > 1 ? [stem(w, lang)] : []
  })

type Entry = { collection: ContentCollection; doc: Record<string, unknown> }

// Password-protected and noindex records are never searchable.
export const searchable = (doc: Record<string, unknown>) =>
  doc.visibility !== 'password' && !(doc.seo as { noindex?: boolean } | null)?.noindex

export function buildSearchIndex(
  entries: Entry[],
  lang: string,
  textOf: (doc: Record<string, unknown>) => string,
): SearchIndex {
  const docs: SearchIndex['docs'] = []
  const index = new Map<string, number[]>()
  for (const { collection, doc } of entries) {
    if (!searchable(doc)) continue
    const n = docs.length
    docs.push([collection, String(doc.id)])
    const own = new Map<string, number>()
    const add = (text: string, weight: number) => {
      for (const w of new Set(terms(text, lang))) own.set(w, (own.get(w) ?? 0) + weight)
    }
    add(String(doc.title || ''), weights.title)
    add(
      `${doc.summary || ''} ${(doc.seo as { description?: string } | null)?.description || ''}`,
      weights.summary,
    )
    add(textOf(doc), weights.body)
    for (const [term, weight] of own) {
      const list = index.get(term) ?? []
      list.push(n, weight)
      index.set(term, list)
    }
  }
  return { v: 1, lang, docs, terms: Object.fromEntries(index) }
}

// Edits (insert, delete, change, swap two neighbours) to turn a into b, giving up past `max`.
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)]
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let value = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        value = Math.min(value, rows[i - 2][j - 2] + 1)
      row.push(value)
      best = Math.min(best, value)
    }
    if (best > max) return max + 1
    rows.push(row)
  }
  return rows[a.length][b.length]
}

const stopWords = new Set(
  'an and are as at be by for from has have in is it its of on or our that the thi to was we were will with you your'.split(
    ' ',
  ),
)
const vocabularies = new WeakMap<SearchIndex, string[]>()
// The index terms a query term reaches, with how much each counts: itself fully, longer words it
// starts (4+ letters) a little less, and near misses (typos) less again.
function reach(index: SearchIndex, term: string): Map<string, number> {
  const out = new Map<string, number>()
  if (index.terms[term]) out.set(term, 1)
  let vocabulary = vocabularies.get(index)
  if (!vocabulary) vocabularies.set(index, (vocabulary = Object.keys(index.terms)))
  const typos = term.length >= 8 ? 2 : term.length >= 4 ? 1 : 0
  for (const word of vocabulary) {
    if (word === term) continue
    if (term.length >= 4 && word.startsWith(term)) out.set(word, Math.max(out.get(word) ?? 0, 0.8))
    else if (typos && /^\D/.test(term) && editDistance(term, word, typos) <= typos)
      out.set(word, Math.max(out.get(word) ?? 0, 0.5))
  }
  return out
}

// The best matches for a query (every term must match), and the index words that matched, for
// marking snippets.
export function searchIndex(
  index: SearchIndex,
  query: string,
  limit = 50,
): { matches: IndexMatch[]; matched: Set<string> } {
  const all = [...new Set(terms(query, index.lang))]
  // Words nearly every English page contains are ignored unless the query is only those.
  const meaningful = index.lang.startsWith('en') ? all.filter((t) => !stopWords.has(t)) : all
  const wanted = (meaningful.length ? meaningful : all).slice(0, 8)
  const matched = new Set<string>()
  if (!wanted.length) return { matches: [], matched }
  let scores: Map<number, number> | null = null
  for (const term of wanted) {
    const own = new Map<number, number>()
    for (const [word, factor] of reach(index, term)) {
      const postings = index.terms[word]
      for (let i = 0; i < postings.length; i += 2) {
        const doc = postings[i]
        if (scores && !scores.has(doc)) continue
        own.set(doc, Math.max(own.get(doc) ?? 0, postings[i + 1] * factor))
        matched.add(word)
      }
    }
    const next = new Map<number, number>()
    for (const [doc, score] of own) next.set(doc, (scores?.get(doc) ?? 0) + score)
    scores = next
    if (!scores.size) return { matches: [], matched }
  }
  const matches = [...scores!]
    .sort(([a, x], [b, y]) => y - x || a - b)
    .slice(0, limit)
    .map(([n, score]) => ({ collection: index.docs[n][0], id: index.docs[n][1], score }))
  return { matches, matched }
}

// About 24 words around the first match in the text, with matching words marked; null when the
// text has none (the title or summary matched).
export function snippet(text: string, matched: Set<string>, lang: string): SnippetPart[] | null {
  const words = [...text.matchAll(wordPattern)].map((m) => ({
    start: m.index!,
    end: m.index! + m[0].length,
    hit: terms(m[0], lang).some((t) => matched.has(t)),
  }))
  const first = words.findIndex((w) => w.hit)
  if (first < 0) return null
  const from = Math.max(0, first - 8)
  const to = Math.min(words.length - 1, first + 16)
  const parts: SnippetPart[] = []
  let at = words[from].start
  const push = (part: string, mark: boolean) => part && parts.push({ text: part, mark })
  if (from > 0) push('… ', false)
  for (let i = from; i <= to; i++) {
    const w = words[i]
    push(text.slice(at, w.start), false)
    push(text.slice(w.start, w.end), w.hit)
    at = w.end
  }
  push(
    to < words.length - 1 ? `${text.slice(at, words[to + 1].start).trimEnd()} …` : text.slice(at),
    false,
  )
  return parts
}
