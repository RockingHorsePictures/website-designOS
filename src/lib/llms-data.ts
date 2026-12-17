import { siteCMS, siteFacts, siteLocale, siteLocales, siteSnapshot, siteView } from './site'
import { localeLabel, localePath } from './locales'
import { absoluteURL, contentCollections, type ContentCollection } from './urls'
import { indexable } from './search/metadata'
import { docPath } from './page-paths'
import { searchText } from './site-search'
import { renderTime } from './schedule'
import {
  pageQuestions,
  type LlmsQuestion,
  type LlmsSection,
  type LlmsService,
  type LlmsSite,
} from './llms'

const headings: Record<ContentCollection, string> = {
  pages: 'Pages',
  services: 'Services',
  'case-studies': 'Case studies',
  posts: 'Blog',
}
const names = (rows: unknown) =>
  [
    ...new Set(
      ((rows as { name?: string | null; topic?: string | null }[] | null) ?? [])
        .map((r) => (r.name ?? r.topic ?? '').trim())
        .filter(Boolean),
    ),
  ].join(', ')

// What llms.txt and llms-full.txt say, in the request's language, from the release visitors see.
// Null when there is nothing to show: no release, a language the site doesn't publish, or (on the
// live production site) answer engines turned off in Search Profile.
export async function llmsData() {
  const view = await siteView()
  const production = process.env.SITE_ENV === 'production' && view === 'live'
  const snapshot = await siteSnapshot()
  const payload = await siteCMS()
  const profile = await payload.findGlobal({ slug: 'search-profile' })
  if (!snapshot || (production && profile.allowAnswerEngines === false)) return null
  const locale = await siteLocale()
  const locales = await siteLocales()
  if (!locales.includes(locale)) return null
  const settings = await payload.findGlobal({ slug: 'site-settings' })
  const url = (path: string) => absoluteURL(localePath(path, locale))
  const now = renderTime()

  const sections: LlmsSection[] = []
  const services: LlmsService[] = []
  const questions: LlmsQuestion[] = []
  const asked = new Set<string>()
  for (const collection of contentCollections) {
    const { docs } = await payload.find({
      collection,
      overrideAccess: false,
      draft: false,
      limit: 500,
      depth: 0,
      sort: '_order',
    })
    const shown = docs.filter((doc) =>
      indexable(production ? doc : { ...doc, demo: false }, docPath(collection, doc), true),
    )
    const entries = shown.map((doc) => ({
      title: doc.title,
      url: url(docPath(collection, doc)),
      description: doc.seo?.description || doc.summary || '',
    }))
    sections.push({ heading: headings[collection], entries, optional: collection === 'posts' })
    shown.forEach((doc, i) => {
      if (collection === 'services')
        services.push({
          ...entries[i],
          text: searchText(doc as unknown as Record<string, unknown>),
        })
      const composition = 'composition' in doc ? doc.composition : null
      for (const q of pageQuestions(composition, entries[i].url, now)) {
        const key = q.question.trim().toLowerCase()
        if (asked.has(key)) continue
        asked.add(key)
        questions.push(q)
      }
    })
  }

  const about = [
    settings.address && `Location: ${settings.address.replace(/\s*\n\s*/g, ', ')}`,
    names(settings.areaServed) && `Serves: ${names(settings.areaServed)}`,
    names(settings.knowsAbout) && `Expertise: ${names(settings.knowsAbout)}`,
    locales.length > 1 && `Languages: ${locales.map(localeLabel).join(', ')}`,
  ].filter((line): line is string => Boolean(line))
  const site: LlmsSite = {
    name: settings.companyName,
    description: settings.description || null,
    about,
    contact: [
      settings.email && `Email: ${settings.email}`,
      settings.phone && `Phone: ${settings.phone}`,
      `Website: ${absoluteURL(localePath('/', locale))}`,
    ].filter((line): line is string => Boolean(line)),
    languages: locales
      .filter((code) => code !== locale)
      .map((code) => ({
        label: localeLabel(code),
        url: absoluteURL(localePath('/llms.txt', code)),
      })),
    fullURL: url('/llms-full.txt'),
    indexURL: url('/llms.txt'),
  }
  return { site, sections, services, questions, facts: await siteFacts(), production }
}

export function llmsResponse(text: string, production: boolean) {
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      ...(production ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }),
    },
  })
}
