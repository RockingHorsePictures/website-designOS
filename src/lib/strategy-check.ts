// The page check's use of Search Strategy (Search Profile) and each page's own search fields:
// claims never to make, words to use, the questions a page says it answers, and what it should
// help a visitor do. Pure: used by the page check (src/app/api/quality) and Site health.
import { terms } from './search-index'
import { searchText } from './site-search'
import { allSections, openingOf, type AnySection } from '../editor/registry/schema'

export type Strategy = {
  customerQuestions?: string | null
  prohibitedClaims?: string | null
  approvedTerminology?: string | null
}
type Add = (level: 'warning' | 'recommendation', field: string, message: string) => void
type StrategyDoc = Record<string, unknown> & {
  title?: string
  summary?: string
  composition?: unknown
  seo?: { intent?: string | null; questions?: { question?: string | null }[] | null } | null
}

// One entry per line, without list markers.
export const strategyLines = (value: string | null | undefined) =>
  (value ?? '')
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)

const fold = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘]/g, "'")
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const unquote = (s: string) => s.replace(/^["“'‘]+|["”'’.]+$/g, '').trim()

// Whether the text uses a word or phrase as a whole (any case or accents; never inside a word).
export function usesPhrase(text: string, phrase: string): boolean {
  const p = fold(unquote(phrase)).replace(/\s+/g, ' ').trim()
  if (!p) return false
  const pattern = escape(p).replace(/ /g, '\\s+')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${pattern}($|[^\\p{L}\\p{N}])`, 'u').test(fold(text))
}

// "Words to use" lines that name a word to avoid: "clients, not customers", "clients (not
// customers)", "use clients instead of customers", "team rather than staff or employees".
export function preferredTerms(value: string | null | undefined) {
  return strategyLines(value).flatMap((line) => {
    const match = line.match(
      /^(?:use\s+)?(.+?)[\s,(]+(?:not|instead of|rather than|never)\s+(.+?)\)?\.?$/i,
    )
    if (!match) return []
    const use = unquote(match[1].replace(/[,(]\s*$/, ''))
    const avoid = match[2]
      .split(/,|\/|\bor\b/i)
      .map(unquote)
      .filter(Boolean)
    return use && avoid.length ? [{ use, avoid }] : []
  })
}

// Small words that don't tell one question from another (stemmed like the text they meet).
const filler = new Set(
  terms(
    'what how why when where which who whom does do did is are was were can could should would will shall the a an you your yours our we us i me my to of for in on at by with and or it its this that these those be been being about much many long get there their they them if any some has have had from into than then so as not no yes',
    'en',
  ),
)
export const keyTerms = (text: string, lang: string) =>
  new Set(terms(text, lang).filter((t) => !filler.has(t) && t.length > 1))
export const overlap = (wanted: Set<string>, found: Set<string>) =>
  wanted.size ? [...wanted].filter((t) => found.has(t)).length / wanted.size : 1

// The questions a page asks visibly: FAQ items, Key answers and headings that are questions.
export function askedOnPage(composition: unknown): string[] {
  const content = (composition as { content?: AnySection[] } | null)?.content ?? []
  return allSections(content).flatMap((s) => {
    const props = (s.props ?? {}) as {
      items?: { question?: unknown }[]
      question?: unknown
      heading?: unknown
    }
    const asked =
      s.type === 'FAQ'
        ? (props.items ?? []).map((i) => i.question)
        : s.type === 'KeyAnswer'
          ? [props.question]
          : typeof props.heading === 'string' && props.heading.trim().endsWith('?')
            ? [props.heading]
            : []
    return asked.filter((q): q is string => typeof q === 'string' && Boolean(q.trim()))
  })
}
export type PageText = { text: string; asked: string[] }
export const pageText = (doc: StrategyDoc): PageText => ({
  text: [doc.title, doc.summary, searchText(doc)].filter(Boolean).join(' '),
  asked: askedOnPage(doc.composition),
})

// 'asked': the page asks the question itself (so its answer is easy to quote); 'covered': its
// words are on the page; null: neither.
export function answers(page: PageText, question: string, lang = 'en'): 'asked' | 'covered' | null {
  const wanted = keyTerms(question, lang)
  if (page.asked.some((q) => overlap(wanted, keyTerms(q, lang)) >= 0.75)) return 'asked'
  if (overlap(wanted, keyTerms(page.text, lang)) >= 0.75) return 'covered'
  return null
}

const actionTypes = new Set(['CallToAction', 'Contact', 'Form', 'Pricing'])
function hasAction(composition: unknown) {
  const content = (composition as { content?: AnySection[] } | null)?.content ?? []
  return allSections(content).some((s) => {
    if (actionTypes.has(s.type)) return true
    const props = (s.props ?? {}) as { secondary?: { href?: string } }
    if (s.type === 'Hero' && props.secondary?.href) return true
    return Boolean(openingOf(s)?.actionHref)
  })
}

export function strategyFindings(doc: StrategyDoc, strategy: Strategy, add: Add, lang = 'en') {
  const page = pageText(doc)
  const visible = [page.text, ...page.asked].join(' ')
  for (const claim of strategyLines(strategy.prohibitedClaims))
    if (usesPhrase(visible, claim))
      add(
        'warning',
        'content',
        `Prohibited claim found: “${unquote(claim)}”. Search Strategy lists it under Claims never to make.`,
      )
  for (const { use, avoid } of preferredTerms(strategy.approvedTerminology))
    for (const word of avoid)
      if (usesPhrase(visible, word) && !usesPhrase(use, word))
        add(
          'recommendation',
          'content',
          `Use “${use}”, not “${word}” (Search Strategy → Words to use).`,
        )
  for (const { question } of doc.seo?.questions ?? []) {
    if (!question?.trim()) continue
    const found = answers(page, question, lang)
    if (!found)
      add(
        'recommendation',
        'seo.questions',
        `Question “${question.trim()}” is not answered on this page. Answer it in a Key answer or Questions and answers section.`,
      )
    else if (found === 'covered')
      add(
        'recommendation',
        'seo.questions',
        `“${question.trim()}” is covered but never asked as a question. A Key answer or Questions and answers section makes the answer easy to quote.`,
      )
  }
  const intent = doc.seo?.intent?.trim()
  if (intent && doc.composition !== undefined && !hasAction(doc.composition))
    add(
      'recommendation',
      'seo.intent',
      `This page should help visitors to “${intent}”, but it has no call to action, form, contact section or button in its opening section (such as a Hero).`,
    )
}

// Site health: the questions clients ask (Search Strategy) that no page answers.
export function unansweredQuestions(pages: PageText[], strategy: Strategy, lang = 'en') {
  return strategyLines(strategy.customerQuestions).filter(
    (question) => !pages.some((page) => answers(page, question, lang)),
  )
}
