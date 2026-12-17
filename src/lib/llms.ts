// llms.txt and llms-full.txt (https://llmstxt.org): what AI answer engines read about the site,
// built from the same release as the website, in each published language. Pure: the routes in
// src/app/llms.txt and src/app/llms-full.txt gather the data (src/lib/llms-data.ts).
import { plainText } from './markdown'
import { allSections, shownSections, type AnySection } from '../editor/registry/schema'
import type { PublicFact } from './public-facts'

export type LlmsEntry = { title: string; url: string; description: string }
export type LlmsSection = { heading: string; entries: LlmsEntry[]; optional?: boolean }
export type LlmsQuestion = { question: string; answer: string; url: string }
export type LlmsService = LlmsEntry & { text: string }
export type LlmsSite = {
  name: string
  description: string | null
  // Short facts about the organisation: what it is, where it is, what it covers.
  about: string[]
  contact: string[]
  // This file in each other published language.
  languages: { label: string; url: string }[]
  fullURL: string
  indexURL: string
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()
const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`
const link = (e: LlmsEntry) =>
  `- [${oneLine(e.title)}](${e.url})${e.description ? `: ${oneLine(e.description)}` : ''}`

// llms.txt: a map of the site. Secondary lists go under "Optional", which readers may skip.
export function llmsIndex(site: LlmsSite, sections: LlmsSection[]): string {
  const lines = [`# ${oneLine(site.name)}`, '']
  if (site.description) lines.push(`> ${oneLine(site.description)}`, '')
  if (site.about.length) lines.push(...site.about.map(oneLine), '')
  lines.push(
    `The full text of our services, questions and answers and verified facts: [llms-full.txt](${site.fullURL})`,
    '',
  )
  const listed = sections.filter((s) => s.entries.length)
  for (const section of [
    ...listed.filter((s) => !s.optional),
    ...listed.filter((s) => s.optional),
  ]) {
    lines.push(`## ${section.optional ? 'Optional' : section.heading}`, '')
    lines.push(...section.entries.map(link), '')
  }
  if (site.languages.length)
    lines.push('## Languages', '', ...site.languages.map((l) => `- [${l.label}](${l.url})`), '')
  if (site.contact.length) lines.push('## Contact', '', ...site.contact.map((c) => `- ${c}`), '')
  return lines.join('\n')
}

// llms-full.txt: the substance in one file, for answers that quote the site.
export function llmsFull(
  site: LlmsSite,
  content: { services: LlmsService[]; questions: LlmsQuestion[]; facts: PublicFact[] },
): string {
  const lines = [`# ${oneLine(site.name)}`, '']
  if (site.description) lines.push(`> ${oneLine(site.description)}`, '')
  if (site.about.length) lines.push(...site.about.map(oneLine), '')
  lines.push(`A map of every page: [llms.txt](${site.indexURL})`, '')
  if (content.services.length) {
    lines.push('## Services', '')
    for (const service of content.services) {
      lines.push(`### ${oneLine(service.title)}`, '', `URL: ${service.url}`, '')
      if (service.description) lines.push(oneLine(service.description), '')
      const text = clip(oneLine(service.text), 6000)
      if (text && text !== oneLine(service.description)) lines.push(text, '')
    }
  }
  if (content.questions.length) {
    lines.push('## Questions and answers', '')
    for (const q of content.questions)
      lines.push(`### ${oneLine(q.question)}`, '', oneLine(q.answer), '', `Source: ${q.url}`, '')
  }
  if (content.facts.length) {
    lines.push('## Verified facts', '')
    for (const fact of content.facts) {
      const { title, publisher, url, date } = fact.source
      const source = [title, publisher, date].filter(Boolean).join(', ')
      lines.push(`- ${oneLine(fact.statement)} (Source: ${source}${url ? `, ${url}` : ''})`)
    }
    lines.push('')
  }
  if (site.contact.length) lines.push('## Contact', '', ...site.contact.map((c) => `- ${c}`), '')
  return lines.join('\n')
}

// The questions a page answers visibly: its FAQ sections and Key answers that ask one.
export function pageQuestions(composition: unknown, url: string, now: number): LlmsQuestion[] {
  const content = (composition as { content?: AnySection[] } | null)?.content ?? []
  return allSections(shownSections(content, now)).flatMap((s): LlmsQuestion[] => {
    if (s.type === 'FAQ')
      return s.props.items
        .filter((i) => i.question.trim() && i.answer.trim())
        .map((i) => ({ question: i.question, answer: plainText(i.answer), url }))
    if (s.type === 'KeyAnswer' && s.props.question.trim() && s.props.answer.trim())
      return [{ question: s.props.question, answer: s.props.answer, url }]
    return []
  })
}
