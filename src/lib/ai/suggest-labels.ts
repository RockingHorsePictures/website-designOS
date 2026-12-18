// The kinds of AI suggestion and what one looks like, for the admin's Suggestions panel
// (src/editor/Suggestions.tsx) without the checking code in src/lib/ai/suggest.ts.
export const suggestKinds = [
  'title',
  'description',
  'faq',
  'links',
  'schema',
  'translate',
  'claims',
] as const
export type SuggestKind = (typeof suggestKinds)[number]
export const isSuggestKind = (value: unknown): value is SuggestKind =>
  suggestKinds.includes(value as SuggestKind)
export const kindLabels: Record<SuggestKind, string> = {
  title: 'Search title',
  description: 'Search description',
  faq: 'FAQs',
  links: 'Internal links',
  schema: 'Structured data gaps',
  translate: 'Translation',
  claims: 'Claim check',
}
export type Verdict = 'supported' | 'unsupported' | 'prohibited'

export type Suggestion = {
  kind: SuggestKind
  // What accepting writes: a field path ('seo.title'), 'composition', 'seo.questions', a
  // relationship ('related') or 'evidence'.
  field: string
  // What the person sees: the proposed text, and for some kinds a second part (an FAQ's answer,
  // a link's anchor text, a claim's rewrite).
  text: string
  detail?: string
  // Claims: the sentence checked, and what was found.
  before?: string
  verdict?: Verdict
  // Claims: the field the sentence is in ('body' for the record's other text).
  in?: string
  ref?: string
  reason: string
  factIds: number[]
  // The language it is written in.
  locale: string
  // What Accept does, in words; null when the suggestion is advice only.
  action: string | null
}
