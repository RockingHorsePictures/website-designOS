import { askedOnPage, strategyLines, type Strategy } from '../strategy-check'
import { searchText } from '../site-search'
import { fold } from '../search-index'
import { localeLabel } from '../locales'
import { kindLabels, type SuggestKind, type Suggestion, type Verdict } from './suggest-labels'

// AI suggestions for one record (the Suggestions panel and the Suggest buttons beside Search title
// and description). Pure: the route (src/lib/ai/suggest-run.ts) loads the record, the verified
// Approved Facts, the Search Strategy and the records it may link to; this module says what to
// ask, checks every answer against them, and works out what accepting one writes. Nothing here
// saves: an accepted suggestion is written as a draft through the AI change log, with Undo.
//
// Every suggestion is checked again when accepted (it comes back from the browser), so a fact
// that isn't verified, a link to a record that doesn't exist, or a field the AI may not fill is
// refused however the suggestion was made.

export { isSuggestKind, kindLabels, suggestKinds, type SuggestKind } from './suggest-labels'
export const suggestCollections = ['pages', 'services', 'case-studies', 'posts'] as const
export type SuggestCollection = (typeof suggestCollections)[number]
export const isSuggestCollection = (value: unknown): value is SuggestCollection =>
  suggestCollections.includes(value as SuggestCollection)

export type Fact = { id: number; statement: string }
// A record this one could link to: `ref` is "<collection>:<id>".
export type Candidate = { ref: string; title: string; summary: string }
// A plain-text field the AI may write (title, summary, search fields and the like).
export type TextField = { path: string; label: string; max: number }

export type SuggestInput = {
  kind: SuggestKind
  collection: SuggestCollection
  record: Record<string, unknown>
  locale: string
  // Translation: the language to write, and the record as it is in that language.
  targetLocale?: string
  target?: Record<string, unknown>
  facts: Fact[]
  strategy: Strategy
  candidates: Candidate[]
  textFields: TextField[]
  siteName: string
}

export type { Suggestion, Verdict } from './suggest-labels'

// Fields that feed structured data, suggested when empty.
const schemaFields: Record<SuggestCollection, { path: string; label: string; max: number }[]> = {
  pages: [
    { path: 'seo.topic', label: 'Primary topic', max: 100 },
    { path: 'seo.intent', label: 'What should this page help the visitor do?', max: 200 },
  ],
  services: [
    { path: 'serviceType', label: 'Kind of service', max: 100 },
    { path: 'seo.topic', label: 'Primary topic', max: 100 },
    { path: 'seo.intent', label: 'What should this page help the visitor do?', max: 200 },
  ],
  'case-studies': [
    { path: 'seo.topic', label: 'Primary topic', max: 100 },
    { path: 'seo.intent', label: 'What should this page help the visitor do?', max: 200 },
  ],
  posts: [
    { path: 'seo.topic', label: 'Primary topic', max: 100 },
    { path: 'seo.intent', label: 'What should this page help the visitor do?', max: 200 },
  ],
}
// Where a link to another record is kept, by this record's collection and the target's.
const linkFields: Record<SuggestCollection, Partial<Record<SuggestCollection, string>>> = {
  pages: { services: 'services', 'case-studies': 'caseStudies' },
  services: { services: 'related', 'case-studies': 'caseStudies' },
  'case-studies': { 'case-studies': 'related', services: 'services' },
  posts: { posts: 'related' },
}
export const linkField = (collection: SuggestCollection, ref: string) =>
  linkFields[collection][ref.split(':')[0] as SuggestCollection] ?? null

// Plain-text fields from a collection's config: text and textarea fields, at the top level, in
// unnamed tabs and rows, and in the "Search & sharing" group. Rich text and sections are not
// included (the composer edits those).
type FieldLike = {
  type?: string
  name?: string
  label?: unknown
  localized?: boolean
  maxLength?: number
  fields?: FieldLike[]
  tabs?: { name?: string; fields?: FieldLike[] }[]
  admin?: { hidden?: boolean; readOnly?: boolean }
}
const skipped = new Set(['slug', 'canonical', 'pagePassword'])
export function plainTextFields(fields: FieldLike[], prefix = ''): TextField[] {
  const found: TextField[] = []
  for (const field of fields) {
    if (field.type === 'tabs')
      for (const tab of field.tabs ?? [])
        if (!tab.name) found.push(...plainTextFields(tab.fields ?? [], prefix))
    if (field.type === 'row' || field.type === 'collapsible')
      found.push(...plainTextFields(field.fields ?? [], prefix))
    if (field.type === 'group' && field.name === 'seo' && !prefix)
      found.push(...plainTextFields(field.fields ?? [], 'seo.'))
    if (
      (field.type === 'text' || field.type === 'textarea') &&
      field.name &&
      field.localized &&
      !skipped.has(field.name) &&
      !field.admin?.hidden &&
      !field.admin?.readOnly
    )
      found.push({
        path: prefix + field.name,
        label: typeof field.label === 'string' ? field.label : field.name,
        max: field.maxLength ?? (field.type === 'text' ? 200 : 1000),
      })
  }
  return found
}

export function valueAt(record: Record<string, unknown> | undefined, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (at, key) =>
        at && typeof at === 'object' ? (at as Record<string, unknown>)[key] : undefined,
      record,
    )
}
// The top-level change that sets one field path (a group is written whole, with its other
// values kept, so the change log and Undo see the whole group).
function setAt(record: Record<string, unknown>, path: string, value: unknown) {
  const [top, ...rest] = path.split('.')
  if (!rest.length) return { [top]: value }
  const group = { ...((record[top] as Record<string, unknown> | null) ?? {}) }
  group[rest.join('.')] = value
  return { [top]: group }
}
const textOf = (value: unknown) => (typeof value === 'string' ? value : '')
const clean = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
const same = (a: string, b: string) =>
  fold(a)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim() ===
  fold(b)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const ids = (value: unknown): number[] =>
  Array.isArray(value)
    ? value
        .map((item) =>
          typeof item === 'number'
            ? item
            : item && typeof item === 'object' && 'id' in item
              ? Number((item as { id: unknown }).id)
              : item && typeof item === 'object' && 'value' in item
                ? Number((item as { value: unknown }).value)
                : NaN,
        )
        .filter(Number.isSafeInteger)
    : []
// The questions this record already asks: its FAQ sections, key answers and question headings,
// and "Questions this page answers".
function askedAlready(record: Record<string, unknown>) {
  const listed = ((valueAt(record, 'seo.questions') as { question?: string }[] | null) ?? []).map(
    (q) => textOf(q?.question),
  )
  return [...askedOnPage(record.composition), ...listed].filter(Boolean)
}
const bodyText = (record: Record<string, unknown>) => searchText(record).slice(0, 12000)

// --- What to ask ---------------------------------------------------------------------------

const maxOutputs: Record<SuggestKind, number> = {
  title: 1024,
  description: 1024,
  faq: 3000,
  links: 1500,
  schema: 1500,
  translate: 6000,
  claims: 4000,
}
const factIdsSchema = { type: 'array', items: { type: 'integer' } }
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const list = (name: string, item: Record<string, unknown>) =>
  object({ [name]: { type: 'array', items: object(item) } })
const schemas: Record<SuggestKind, Record<string, unknown>> = {
  title: list('options', {
    text: { type: 'string' },
    reason: { type: 'string' },
    factIds: factIdsSchema,
  }),
  description: list('options', {
    text: { type: 'string' },
    reason: { type: 'string' },
    factIds: factIdsSchema,
  }),
  faq: list('items', {
    question: { type: 'string' },
    answer: { type: 'string' },
    reason: { type: 'string' },
    factIds: factIdsSchema,
  }),
  links: list('links', {
    ref: { type: 'string' },
    anchor: { type: 'string' },
    reason: { type: 'string' },
  }),
  schema: list('fields', {
    field: { type: 'string' },
    value: { type: 'string' },
    reason: { type: 'string' },
    factIds: factIdsSchema,
  }),
  translate: list('fields', { field: { type: 'string' }, value: { type: 'string' } }),
  claims: list('claims', {
    field: { type: 'string' },
    sentence: { type: 'string' },
    verdict: { type: 'string', enum: ['supported', 'unsupported', 'prohibited'] },
    rewrite: { type: 'string' },
    reason: { type: 'string' },
    factIds: factIdsSchema,
  }),
}

function instructionsFor(input: SuggestInput) {
  const language = localeLabel(input.locale)
  const write = `Write in ${language}.`
  switch (input.kind) {
    case 'title':
      return `${write} Suggest up to 3 search titles for this record: 30 to 60 characters, each saying plainly what the page offers, with the most important words first. The site name (${input.siteName}) is added automatically, so leave it out. reason: one sentence on why it is better.`
    case 'description':
      return `${write} Suggest up to 3 search descriptions for this record: 120 to 160 characters, summarising what the page offers and giving a reason to visit. reason: one sentence on why it is better.`
    case 'faq':
      return `${write} Suggest up to 5 questions a client would ask that this record can answer, each with an answer of one to three sentences based only on the record and the approved facts. Prefer the customer questions from the strategy. Leave out questions the record already asks (askedAlready). reason: why a client would ask it.`
    case 'links':
      return `${write} Suggest up to 5 records from candidates that a reader of this record should be pointed to, each with link text of 2 to 6 words. Use only refs from candidates, and leave out records already linked (linked). reason: why the reader would want it.`
    case 'schema':
      return `${write} Fill these empty fields, which search engines read as structured data, only where the record clearly supports a value: ${schemaFields[
        input.collection
      ]
        .filter((f) => input.record && !textOf(valueAt(input.record, f.path)).trim())
        .map((f) => `${f.path} ("${f.label}", at most ${f.max} characters)`)
        .join('; ')}. reason: one sentence on what it is based on.`
    case 'translate':
      return `Translate the fields of this record from ${language} into ${localeLabel(
        input.targetLocale ?? '',
      )}. Keep names, numbers and facts unchanged, keep each within its limit (fields), and use the approved terminology, translated consistently. Return each field by its path. Leave out empty fields.`
    case 'claims':
      return `${write} Check each factual claim in the record: results, numbers, clients, awards, capabilities, and words such as best, leading, first or award-winning. For each: quote the sentence exactly as it appears; field is the path from fields where it appears, or "body" for the page's other text; verdict is "supported" when an approved fact supports it (list factIds), "prohibited" when it matches a prohibited claim, otherwise "unsupported". For unsupported and prohibited claims, rewrite the sentence keeping only what is supported (or an empty rewrite to remove it); for supported claims, rewrite is an empty string. reason: one sentence for the person checking.`
  }
}

// The record and what the AI may use, as JSON text.
export function contextFor(input: SuggestInput) {
  const { record, kind } = input
  const fields = Object.fromEntries(
    input.textFields
      .map((f) => [f.path, textOf(valueAt(record, f.path))] as const)
      .filter(([, value]) => value.trim()),
  )
  const context: Record<string, unknown> = {
    site: input.siteName,
    language: localeLabel(input.locale),
    record: { type: input.collection, title: textOf(record.title), fields, body: bodyText(record) },
    approvedFacts: input.facts.slice(0, 100),
    strategy: {
      customerQuestions: strategyLines(input.strategy.customerQuestions),
      prohibitedClaims: strategyLines(input.strategy.prohibitedClaims),
      approvedTerminology: strategyLines(input.strategy.approvedTerminology),
    },
  }
  if (kind === 'faq') context.askedAlready = askedAlready(record)
  if (kind === 'links') {
    context.candidates = input.candidates.slice(0, 120)
    const linked = new Set(
      Object.values(linkFields[input.collection]).flatMap((name) => ids(record[name!])),
    )
    context.linked = input.candidates
      .filter((c) => linkField(input.collection, c.ref) && linked.has(Number(c.ref.split(':')[1])))
      .map((c) => c.ref)
  }
  if (kind === 'translate')
    context.fields = input.textFields
      .filter((f) => fields[f.path])
      .map((f) => ({ path: f.path, max: f.max }))
  if (kind === 'claims') context.fields = input.textFields.map((f) => f.path)
  return JSON.stringify(context)
}

export function requestFor(input: SuggestInput) {
  return {
    kind: input.kind,
    instructions: instructionsFor(input),
    context: contextFor(input),
    schema: schemas[input.kind],
    maxOutput: maxOutputs[input.kind],
    effort: (input.kind === 'claims' ? 'medium' : 'low') as 'low' | 'medium',
  }
}

// --- Checking answers ----------------------------------------------------------------------

const rows = (data: unknown, name: string): Record<string, unknown>[] => {
  const value = data && typeof data === 'object' ? (data as Record<string, unknown>)[name] : null
  return Array.isArray(value)
    ? value
        .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
        .slice(0, 20)
    : []
}
const factList = (value: unknown) => (Array.isArray(value) ? value.map(Number) : [])

// The AI's answer as suggestions, each checked (anything that fails a check is left out).
export function suggestionsFrom(input: SuggestInput, data: unknown): Suggestion[] {
  const base = { kind: input.kind, locale: input.locale }
  const raw: Suggestion[] = (() => {
    switch (input.kind) {
      case 'title':
      case 'description':
        return rows(data, 'options').map((o) => ({
          ...base,
          field: input.kind === 'title' ? 'seo.title' : 'seo.description',
          text: textOf(o.text),
          reason: textOf(o.reason),
          factIds: factList(o.factIds),
          action: null,
        }))
      case 'faq':
        return rows(data, 'items').map((o) => ({
          ...base,
          field: input.collection === 'pages' ? 'composition' : 'seo.questions',
          text: textOf(o.question),
          detail: textOf(o.answer),
          reason: textOf(o.reason),
          factIds: factList(o.factIds),
          action: null,
        }))
      case 'links':
        return rows(data, 'links').map((o) => ({
          ...base,
          field: '',
          ref: textOf(o.ref),
          text: '',
          detail: textOf(o.anchor),
          reason: textOf(o.reason),
          factIds: [],
          action: null,
        }))
      case 'schema':
        return rows(data, 'fields').map((o) => ({
          ...base,
          field: textOf(o.field),
          text: textOf(o.value),
          reason: textOf(o.reason),
          factIds: factList(o.factIds),
          action: null,
        }))
      case 'translate':
        return rows(data, 'fields').map((o) => ({
          ...base,
          locale: input.targetLocale ?? '',
          field: textOf(o.field),
          text: textOf(o.value),
          reason: `Translated into ${localeLabel(input.targetLocale ?? '')}.`,
          factIds: [],
          action: null,
        }))
      case 'claims':
        return rows(data, 'claims').map((o) => ({
          ...base,
          field: textOf(o.field),
          in: textOf(o.field),
          before: textOf(o.sentence),
          verdict: textOf(o.verdict) as Verdict,
          text: textOf(o.sentence),
          detail: textOf(o.rewrite),
          reason: textOf(o.reason),
          factIds: factList(o.factIds),
          action: null,
        }))
    }
  })()
  const seen = new Set<string>()
  return raw
    .map((s) => checkSuggestion(input, s))
    .filter((s): s is Suggestion => {
      if (!s) return false
      const key = `${s.field}|${s.ref ?? ''}|${fold(s.text)}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

// A suggestion checked against the record, facts and links as they are now: cleaned, with what
// Accept would do, or null when it can't be used. Used for the AI's answer and again on Accept.
export function checkSuggestion(input: SuggestInput, s: Partial<Suggestion>): Suggestion | null {
  if (!s || s.kind !== input.kind) return null
  const { record, collection } = input
  const verified = new Set(input.facts.map((f) => f.id))
  const factIds = [...new Set((s.factIds ?? []).map(Number))].filter((id) => verified.has(id))
  const reason = clean(s.reason, 300)
  const base = { kind: input.kind, reason, factIds, locale: input.locale }
  switch (input.kind) {
    case 'title':
    case 'description': {
      const field = input.kind === 'title' ? 'seo.title' : 'seo.description'
      const text = clean(s.text, input.kind === 'title' ? 70 : 320)
      if (text.length < (input.kind === 'title' ? 10 : 50)) return null
      if (same(text, textOf(valueAt(record, field)))) return null
      return { ...base, field, text, action: `Use as the ${kindLabels[input.kind].toLowerCase()}` }
    }
    case 'faq': {
      const text = clean(s.text, 200)
      const detail = clean(s.detail, 1500)
      if (text.length < 8 || !detail) return null
      if (askedAlready(record).some((q) => same(q, text))) return null
      return collection === 'pages'
        ? { ...base, field: 'composition', text, detail, action: 'Add to the page’s FAQ section' }
        : {
            ...base,
            field: 'seo.questions',
            text,
            detail,
            action: 'Add to “Questions this page answers”',
          }
    }
    case 'links': {
      const target = input.candidates.find((c) => c.ref === s.ref)
      if (!target) return null
      const field = linkField(collection, target.ref)
      const id = Number(target.ref.split(':')[1])
      if (field && ids(record[field]).includes(id)) return null
      const detail = clean(s.detail, 80)
      return {
        ...base,
        factIds: [],
        field: field ?? '',
        ref: target.ref,
        text: target.title,
        detail,
        action: field ? 'Add to this record’s related links' : null,
      }
    }
    case 'schema': {
      const known = schemaFields[collection].find((f) => f.path === s.field)
      if (!known || textOf(valueAt(record, known.path)).trim()) return null
      const text = clean(s.text, known.max)
      if (!text) return null
      return { ...base, field: known.path, text, action: `Fill “${known.label}”` }
    }
    case 'translate': {
      const target = input.targetLocale
      const known = input.textFields.find((f) => f.path === s.field)
      if (!target || target === input.locale || !known) return null
      if (!textOf(valueAt(record, known.path)).trim()) return null
      const text = clean(s.text, known.max)
      if (!text) return null
      if (same(text, textOf(valueAt(input.target, known.path)))) return null
      return {
        ...base,
        locale: target,
        factIds: [],
        field: known.path,
        text,
        action: `Use as the ${localeLabel(target)} ${known.label.toLowerCase()}`,
      }
    }
    case 'claims': {
      const verdict = s.verdict
      if (verdict !== 'supported' && verdict !== 'unsupported' && verdict !== 'prohibited')
        return null
      const sentence = clean(s.before, 600)
      const location = s.in ?? s.field
      const plain = input.textFields.find((f) => f.path === location)
      // The sentence must really be on the record, where the AI says it is.
      const where = plain ? textOf(valueAt(record, plain.path)) : bodyText(record)
      if (sentence.length < 8 || !where.replace(/\s+/g, ' ').includes(sentence)) return null
      const claim = {
        ...base,
        before: sentence,
        text: sentence,
        verdict,
        in: plain?.path ?? 'body',
      }
      if (verdict === 'supported') {
        if (!factIds.length) return null
        const linked = ids(record.evidence)
        const adds = factIds.filter((id) => !linked.includes(id))
        return {
          ...claim,
          field: 'evidence',
          action: adds.length ? 'Add the supporting facts to “Supporting facts”' : null,
        }
      }
      const detail = clean(s.detail, 600)
      return {
        ...claim,
        field: plain ? plain.path : 'body',
        detail,
        action: plain ? (detail ? 'Replace the sentence' : 'Remove the sentence') : null,
      }
    }
  }
}

// --- Accepting -----------------------------------------------------------------------------

const newSectionId = () => `faq-${Math.random().toString(36).slice(2, 10)}`

// The draft change that accepting a checked suggestion makes to the record as it is now (in the
// suggestion's language). Throws, with a message for the person, when it no longer applies.
export function changeFor(
  s: Suggestion,
  current: Record<string, unknown>,
  sectionId: () => string = newSectionId,
): Record<string, unknown> {
  if (!s.action) throw new Error('This suggestion is advice only; make the change yourself.')
  switch (s.kind) {
    case 'title':
    case 'description':
    case 'schema':
    case 'translate':
      return setAt(current, s.field, s.text)
    case 'faq': {
      if (s.field === 'seo.questions') {
        const questions = (valueAt(current, 'seo.questions') as unknown[] | null) ?? []
        return setAt(current, 'seo.questions', [...questions, { question: s.text }])
      }
      const composition = structuredClone(
        (current.composition as { content?: unknown[] } | null) ?? {
          root: { props: {} },
          content: [],
        },
      ) as { root?: unknown; content: { type: string; props: Record<string, unknown> }[] }
      composition.content ??= []
      const item = { question: s.text, answer: s.detail ?? '' }
      const faq = composition.content.find((section) => section.type === 'FAQ')
      if (faq) {
        const items = (faq.props.items as unknown[] | undefined) ?? []
        if (items.length >= 40) throw new Error('The FAQ section already has 40 questions.')
        faq.props.items = [...items, item]
      } else
        composition.content.push({
          type: 'FAQ',
          props: { id: sectionId(), heading: 'Questions', items: [item], structuredData: true },
        })
      return { composition }
    }
    case 'links': {
      const id = Number(s.ref?.split(':')[1])
      const linked = ids(current[s.field])
      if (linked.includes(id)) throw new Error('This record already links there.')
      return { [s.field]: [...linked, id] }
    }
    case 'claims': {
      if (s.field === 'evidence') {
        const linked = ids(current.evidence)
        const adds = s.factIds.filter((id) => !linked.includes(id))
        if (!adds.length) throw new Error('These facts already support this record.')
        return { evidence: [...linked, ...adds] }
      }
      const text = textOf(valueAt(current, s.field))
      const sentence = s.before ?? ''
      const flat = text.replace(/[ \t]+/g, ' ')
      if (!sentence || !flat.includes(sentence))
        throw new Error('That sentence has changed since it was checked. Check again.')
      const replaced = flat
        .replace(sentence, s.detail ?? '')
        .replace(/ {2,}/g, ' ')
        .replace(/ +([.,;:!?])/g, '$1')
        .trim()
      return setAt(current, s.field, replaced)
    }
  }
}

// The sentence Changes by AI shows for an accepted suggestion.
export function rationaleFor(s: Suggestion, person: string) {
  const facts = s.factIds.length ? ` Facts: ${s.factIds.map((id) => `#${id}`).join(', ')}.` : ''
  const why = s.reason ? ` ${s.reason.replace(/\.?$/, '.')}` : ''
  return `${kindLabels[s.kind]} suggested by AI and accepted by ${person}.${why}${facts}`.slice(
    0,
    500,
  )
}
