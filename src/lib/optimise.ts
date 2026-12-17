import type { SiteAuditInput } from './site-audit'
import {
  answers,
  keyTerms,
  overlap,
  pageText,
  unansweredQuestions,
  type PageText,
  type Strategy,
} from './strategy-check'
import { defaultLocale } from './locales'

// Optimise (Overview, src/lib/ai/optimise-run.ts): the safe fixes the site's AI makes in one
// named batch of drafts that a person reviews, keeps or undoes in Changes by AI, then saves a
// Preview and publishes. What to fix is decided here, without AI; the AI writes each fix.
// Owner decisions 2026-12-17: search titles and descriptions, image descriptions, FAQ answers
// for questions clients ask, and related links; admins and editors; up to 25 fixes, or all.

import { optimiseKinds, optimiseLabels, type OptimiseKind } from './optimise-labels'
export { optimiseKinds, optimiseLabels, type OptimiseKind }
export type OptimiseCollection = 'media' | 'pages' | 'services' | 'case-studies' | 'posts'
export type OptimiseTask = {
  kind: OptimiseKind
  collection: OptimiseCollection
  id: number
  // The record, as the person knows it.
  title: string
  // What is wrong, in a few words (also the start of each change's rationale).
  why: string
  // FAQ: the questions clients ask that this page should answer.
  questions?: string[]
}
export type OptimiseResult = {
  status: 'fixed' | 'skipped' | 'failed'
  fixes: number
  note: string
}
export type PlannedTask = OptimiseTask & { result?: OptimiseResult }

// "Up to 25" (one batch) or "everything" (until the plan or the AI caps run out).
export const batchFixes = 25
export const everythingFixes = 500
// Search titles and descriptions outside these lengths are rewritten (as the page check says).
export const titleRange = { min: 25, max: 65 }
export const descriptionRange = { min: 50, max: 170 }
// Related links: records with none get up to this many.
export const linksPerRecord = 3
// FAQ answers per page per run.
export const faqPerPage = 3

const linkFields: Record<'services' | 'case-studies' | 'posts', string[]> = {
  services: ['related', 'caseStudies'],
  'case-studies': ['related', 'services'],
  posts: ['related'],
}
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const listed = (value: unknown) => Array.isArray(value) && value.length > 0
const fold = (value: string) => value.toLowerCase().replace(/\s+/g, ' ').trim()

// Records search engines see: in the site, indexable, not a template, demo or private page.
export function indexable(doc: Record<string, unknown>) {
  const seo = (doc.seo ?? {}) as { noindex?: boolean }
  return (
    doc.includeInSite !== false &&
    !seo.noindex &&
    doc.isTemplate !== true &&
    doc.demo !== true &&
    doc.visibility !== 'password'
  )
}

// The page (of those given) whose words best match the question; null when none share a word.
export function bestPage(question: string, pages: { id: number; text: PageText }[], lang: string) {
  const wanted = keyTerms(question, lang)
  let best: { id: number; score: number } | null = null
  for (const page of pages) {
    const score = overlap(wanted, keyTerms(page.text.text, lang))
    if (score > 0 && (!best || score > best.score)) best = { id: page.id, score }
  }
  return best?.id ?? null
}

// Whether a suggested FAQ question is one of the questions clients ask (most of its words).
export function asksQuestion(suggested: string, wanted: string[], lang = defaultLocale) {
  const terms = keyTerms(suggested, lang)
  return wanted.some((q) => {
    const want = keyTerms(q, lang)
    return overlap(want, terms) >= 0.6 && overlap(terms, want) >= 0.5
  })
}

// Everything Optimise would fix, most useful first: image descriptions (visitors who can't see
// them), then search descriptions and titles, then FAQ answers, then related links.
export function planOptimise(input: SiteAuditInput): OptimiseTask[] {
  const tasks: OptimiseTask[] = []
  for (const m of input.media)
    if (!m.decorative && !text(m.alt) && m.filename)
      tasks.push({
        kind: 'alt',
        collection: 'media',
        id: Number(m.id),
        title: String(m.filename),
        why: 'The image has no description',
      })

  type Doc = { collection: Exclude<OptimiseCollection, 'media'>; doc: Record<string, unknown> }
  const docs: Doc[] = []
  for (const [collection, list] of Object.entries(input.documents))
    for (const doc of list)
      if (indexable(doc))
        docs.push({
          collection: collection as Doc['collection'],
          doc: doc as Record<string, unknown>,
        })
  const seoOf = (doc: Record<string, unknown>) =>
    (doc.seo ?? {}) as { title?: string; description?: string }
  const titleOf = (doc: Record<string, unknown>) => text(seoOf(doc).title) || text(doc.title)
  const descriptionOf = (doc: Record<string, unknown>) =>
    text(seoOf(doc).description) || text(doc.summary)
  const count = (values: string[]) => {
    const seen = new Map<string, number>()
    for (const v of values) if (v) seen.set(fold(v), (seen.get(fold(v)) ?? 0) + 1)
    return seen
  }
  const titles = count(docs.map((d) => titleOf(d.doc)))
  const descriptions = count(docs.map((d) => descriptionOf(d.doc)))
  const named = (doc: Record<string, unknown>) => text(doc.title) || `#${doc.id}`

  for (const { collection, doc } of docs) {
    const description = descriptionOf(doc)
    const why = !description
      ? 'There is no search description'
      : description.length < descriptionRange.min
        ? `The search description is short (${description.length} characters)`
        : description.length > descriptionRange.max
          ? `The search description is long (${description.length} characters)`
          : (descriptions.get(fold(description)) ?? 0) > 1
            ? 'Another page has the same search description'
            : ''
    if (why)
      tasks.push({ kind: 'description', collection, id: Number(doc.id), title: named(doc), why })
  }
  for (const { collection, doc } of docs) {
    const title = titleOf(doc)
    const why =
      title.length < titleRange.min
        ? `The search title is short (${title.length} characters)`
        : title.length > titleRange.max
          ? `The search title is long (${title.length} characters)`
          : (titles.get(fold(title)) ?? 0) > 1
            ? 'Another page has the same search title'
            : ''
    if (why) tasks.push({ kind: 'title', collection, id: Number(doc.id), title: named(doc), why })
  }

  // Questions clients ask that no page answers, each given to the page that comes closest.
  const pages = docs
    .filter((d) => d.collection === 'pages')
    .map((d) => ({ id: Number(d.doc.id), doc: d.doc, text: pageText(d.doc) }))
  const unanswered = unansweredQuestions(
    docs.map((d) => pageText(d.doc)),
    input.searchProfile as Strategy,
    defaultLocale,
  )
  const home = pages.find((p) => ['home', '', '/'].includes(text(p.doc.slug)))
  const byPage = new Map<number, string[]>()
  for (const question of unanswered) {
    const id = bestPage(question, pages, defaultLocale) ?? home?.id
    if (id !== undefined) byPage.set(id, [...(byPage.get(id) ?? []), question])
  }
  for (const page of pages) {
    const questions = byPage.get(page.id)
    if (questions?.length)
      tasks.push({
        kind: 'faq',
        collection: 'pages',
        id: page.id,
        title: named(page.doc),
        why: `No page answers ${questions.length === 1 ? 'a question' : `${questions.length} questions`} clients ask`,
        questions: questions.slice(0, faqPerPage),
      })
  }

  for (const { collection, doc } of docs) {
    if (collection === 'pages') continue
    if (linkFields[collection].some((field) => listed(doc[field]))) continue
    tasks.push({
      kind: 'links',
      collection,
      id: Number(doc.id),
      title: named(doc),
      why: 'It links to no related work',
    })
  }
  return tasks
}

// How many of each kind a plan holds.
export function planCounts(tasks: OptimiseTask[]) {
  const counts = Object.fromEntries(optimiseKinds.map((k) => [k, 0])) as Record<
    OptimiseKind,
    number
  >
  for (const task of tasks) counts[task.kind]++
  return counts
}

// The batch's name in Changes by AI.
export function optimiseName(at: Date, scope: 'batch' | 'all') {
  const day = at.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return `Optimise, ${day}${scope === 'all' ? ' (everything)' : ''}`
}

// The sentence Changes by AI shows for one Optimise change.
export function optimiseRationale(
  task: Pick<OptimiseTask, 'kind' | 'why'>,
  person: string,
  reason = '',
  facts: number[] = [],
) {
  const label = optimiseLabels[task.kind].one
  const because = reason ? ` ${reason.replace(/\.?$/, '.')}` : ''
  const cited = facts.length ? ` Facts: ${facts.map((id) => `#${id}`).join(', ')}.` : ''
  return `Optimise, started by ${person}: ${task.why.replace(/\.?$/, '.')} Wrote the ${label}.${because}${cited}`.slice(
    0,
    500,
  )
}

// Whether a planned fix is still wanted on the record as it is now (a person may have fixed it
// since the run was planned), and for FAQs which questions are still unanswered. Duplicates are
// not checked again (that needs the other records); the AI's text never repeats the current one.
export function stillWanted(
  task: OptimiseTask,
  record: Record<string, unknown>,
): { wanted: boolean; questions?: string[] } {
  const seo = (record.seo ?? {}) as { title?: string; description?: string }
  const duplicate = /same/.test(task.why)
  switch (task.kind) {
    case 'title': {
      const title = text(seo.title) || text(record.title)
      return {
        wanted: duplicate || title.length < titleRange.min || title.length > titleRange.max,
      }
    }
    case 'description': {
      const description = text(seo.description) || text(record.summary)
      return {
        wanted:
          duplicate ||
          description.length < descriptionRange.min ||
          description.length > descriptionRange.max,
      }
    }
    case 'links':
      return {
        wanted:
          task.collection !== 'pages' &&
          task.collection !== 'media' &&
          !linkFields[task.collection].some((field) => listed(record[field])),
      }
    case 'faq': {
      const page = pageText(record)
      const questions = (task.questions ?? []).filter((q) => !answers(page, q, defaultLocale))
      return { wanted: questions.length > 0, questions }
    }
    case 'alt':
      return { wanted: !text(record.alt) && record.decorative !== true }
  }
}
