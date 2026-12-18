import { auditContent, type Finding } from './quality'
import { type Composition } from '../editor/registry/schema'
import { readComposition } from '../editor/registry/diagnose'
import { markdownLinks } from './markdown'
import { type ContentCollection } from './urls'
import { navigationLinks } from './navigation'
import type { Navigation } from '../payload-types'
import { contrastChecks } from '../design-system/contrast'
import { darkTokenDefaults, offersDark } from '../design-system/tokens'
import { defaultLocale, enabledLocales, localeLabel } from './locales'
import { pageText, unansweredQuestions, type PageText, type Strategy } from './strategy-check'
import { fixHref, pageScore, type PageScore } from './page-score'
import { builtinPhrases, reviewedLanguages, type InterfaceTextOverrides } from './interface-text'
import { docPath } from './page-paths'

// Whole-site checks over the editable workspace: what an owner can fix in the CMS without AI.
// The same report feeds the admin Overview, the audit CLI and the AI tools.
// `fix` opens the record at the finding's field, or the composer (src/lib/page-score.ts).
export type SiteFinding = Finding & { target: string; admin?: string; fix?: string }
// Each record's page check score, for the site-wide view.
export type PageReport = PageScore & {
  target: string
  admin: string
  findings: number
  // Blockers, warnings and suggestions on this record.
  counts: Record<Finding['level'], number>
}
export type SiteAuditInput = {
  documents: Record<ContentCollection, Record<string, unknown>[]>
  navigation: Pick<Navigation, 'primary' | 'secondary' | 'footer'>
  settings: Record<string, unknown>
  searchProfile: Record<string, unknown>
  // Theme colours; left out, the contrast check is skipped.
  theme?: Record<string, unknown>
  media: {
    id: number
    alt?: string | null
    decorative?: boolean | null
    filename?: string | null
  }[]
  redirects: { from: string; to: string }[]
}
export type SiteAudit = {
  generatedAt: string
  score: number
  counts: Record<Finding['level'], number>
  findings: SiteFinding[]
  // Every record in the site, lowest score first.
  pages: PageReport[]
  // The same problems as lists, for alerts (src/lib/health-alerts.ts).
  issues: {
    // Internal links to a path that isn't a page here, and where they are.
    broken: { path: string; from: string; admin: string }[]
    unanswered: string[]
    missingAlt: number
    // Indexable records with little text of their own.
    thin: { target: string; admin: string; words: number }[]
    // Every path the site has.
    paths: string[]
  }
}
// Fewer words than this on an indexable record counts as thin (as the crawler does).
export const thinWords = 150

function linksIn(composition: Composition): string[] {
  const out: string[] = []
  const visit = (value: unknown, key = '') => {
    if (typeof value === 'string') {
      if (['body', 'intro', 'answer', 'description', 'transcript', 'quote'].includes(key))
        for (const link of markdownLinks(value)) out.push(link.href)
      else if (key === 'href' && value) out.push(value)
    } else if (Array.isArray(value)) value.forEach((v) => visit(v, key))
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) visit(v, k)
  }
  composition.content.forEach((s) => visit(s.props))
  return out
}
const internalPath = (href: string) => {
  if (!/^\/(?!\/)/.test(href)) return null
  return href.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
}

export function auditSite(input: SiteAuditInput): SiteAudit {
  const findings: SiteFinding[] = []
  const media = Object.fromEntries(input.media.map((m) => [m.id, m]))
  const paths = new Map<string, string>()
  const linked = new Set<string>(['/'])
  const titles = new Map<string, string[]>()
  const descriptions = new Map<string, string[]>()
  const outgoing: { from: string; admin: string; href: string }[] = []
  // What each indexable record says and asks, for the questions clients ask.
  const texts: PageText[] = []
  const pages: PageReport[] = []
  const broken: SiteAudit['issues']['broken'] = []
  const thin: SiteAudit['issues']['thin'] = []
  const labels: Record<ContentCollection, string> = {
    pages: 'Page',
    services: 'Service',
    'case-studies': 'Case study',
    posts: 'Post',
  }
  for (const [collection, docs] of Object.entries(input.documents) as [
    ContentCollection,
    Record<string, unknown>[],
  ][])
    for (const doc of docs) {
      if (doc.includeInSite === false) continue
      const path = docPath(collection, doc)
      const target = `${labels[collection]}: ${doc.title}`
      const admin = `/admin/collections/${collection}/${doc.id}`
      paths.set(path, target)
      const own = auditContent(doc as Parameters<typeof auditContent>[0], {
        media,
        strategy: input.searchProfile as Strategy,
        lang: defaultLocale,
      })
      for (const f of own)
        findings.push({ ...f, target, admin, fix: fixHref(admin, f.field, collection) })
      const levels = { blocker: 0, warning: 0, recommendation: 0 }
      for (const f of own) levels[f.level]++
      pages.push({ ...pageScore(own), target, admin, findings: own.length, counts: levels })
      if (!(doc.seo as { noindex?: boolean } | null)?.noindex) {
        const text = pageText(doc)
        texts.push(text)
        const words = text.text.split(/\s+/).filter(Boolean).length
        if (words < thinWords) thin.push({ target, admin, words })
      }
      const seo = (doc.seo || {}) as { title?: string; description?: string; noindex?: boolean }
      if (!seo.noindex) {
        const title = (seo.title || String(doc.title)).trim().toLowerCase()
        const description = (seo.description || String(doc.summary || '')).trim().toLowerCase()
        titles.set(title, [...(titles.get(title) || []), target])
        if (description)
          descriptions.set(description, [...(descriptions.get(description) || []), target])
      }
      // The sections the site shows.
      if (doc.composition)
        for (const href of linksIn(readComposition(doc.composition).composition))
          outgoing.push({ from: target, admin, href })
    }
  const add = (level: Finding['level'], target: string, message: string, admin?: string) =>
    findings.push({ level, field: 'site', target, message, admin })
  if (!paths.has('/'))
    add('blocker', 'Site', 'Create a page with the slug "home" to be the homepage.')
  for (const [, targets] of titles)
    if (targets.length > 1)
      add(
        'warning',
        targets.join(', '),
        'These pages share the same search title. Make each one distinct.',
      )
  for (const [, targets] of descriptions)
    if (targets.length > 1)
      add('recommendation', targets.join(', '), 'These pages share the same search description.')

  const redirects = new Map(input.redirects.map((r) => [r.from, r.to]))
  const exists = (path: string) =>
    paths.has(path) ||
    redirects.has(path) ||
    ['/services', '/case-studies', '/team', '/blog', '/search'].includes(path) ||
    /^\/(blog\/category|team)\/[a-z0-9-]+$/.test(path) ||
    /^\/(api|admin)\//.test(path)
  for (const link of navigationLinks(input.navigation)) {
    const path = internalPath(link.url)
    if (!path) continue
    linked.add(redirects.get(path) || path)
    if (!exists(path))
      broken.push({ path, from: `Navigation: ${link.name}`, admin: '/admin/globals/navigation' })
    if (!exists(path))
      add(
        'warning',
        `Navigation: ${link.name}`,
        `Links to ${path}, which is not a page in this site.`,
        '/admin/globals/navigation',
      )
  }
  for (const link of outgoing) {
    const path = internalPath(link.href)
    if (!path) continue
    linked.add(redirects.get(path) || path)
    if (!exists(path)) broken.push({ path, from: link.from, admin: link.admin })
    if (!exists(path))
      add(
        'warning',
        link.from,
        `A section links to ${path}, which is not a page in this site.`,
        link.admin,
      )
  }
  // Records reached from their index pages count as linked when the index itself is linked.
  for (const [path, target] of paths) {
    const index = path.match(/^\/(services|case-studies|blog)\//)?.[1]
    if (linked.has(path) || (index && linked.has(`/${index}`))) continue
    add(
      'recommendation',
      target,
      'Nothing in the navigation or other pages links here, so visitors and crawlers may not find it.',
    )
  }
  const s = input.settings
  const settingsAdmin = '/admin/globals/site-settings'
  if (!String(s.description || '').trim())
    add(
      'recommendation',
      'Site Settings',
      'Add a company description; it is used for search results, sharing and llms.txt.',
      settingsAdmin,
    )
  if (!s.logo) add('recommendation', 'Site Settings', 'Add a main logo.', settingsAdmin)
  if (!s.siteIcon) add('recommendation', 'Site Settings', 'Add a browser icon.', settingsAdmin)
  if (!s.defaultShareImage)
    add(
      'recommendation',
      'Site Settings',
      'Add a default sharing image for links shared on social media and messaging apps.',
      settingsAdmin,
    )
  if (!s.email && !s.phone)
    add(
      'recommendation',
      'Site Settings',
      'Add contact details; they appear in Contact sections and structured data.',
      settingsAdmin,
    )
  // Design OS's translations of the fixed interface phrases are a starting point: a fluent
  // speaker should check them once per language (Site Settings → Interface text).
  const overrides = s.interfaceText as InterfaceTextOverrides | null | undefined
  const reviewed = reviewedLanguages(overrides)
  for (const language of enabledLocales(s).filter((l) => l !== 'en' && !reviewed.includes(l))) {
    const builtin = builtinPhrases(language, overrides)
    if (builtin.length)
      add(
        'recommendation',
        'Interface text',
        `${builtin.length} interface phrases in ${localeLabel(language)} use Design OS's built-in translation. Have a fluent speaker review them in Site Settings → Interface text and mark them reviewed.`,
        settingsAdmin,
      )
  }
  const profileAdmin = '/admin/globals/search-profile'
  if (input.searchProfile.allowSearchCrawlers === false)
    add(
      'warning',
      'Search Strategy',
      'Search engines are blocked. The site will not appear in search results.',
      profileAdmin,
    )
  if (input.searchProfile.allowAnswerEngines === false)
    add(
      'recommendation',
      'Search Strategy',
      'AI answer engines are blocked, so assistants such as ChatGPT search, Perplexity and Claude cannot cite the site.',
      profileAdmin,
    )
  const unanswered = unansweredQuestions(texts, input.searchProfile as Strategy, defaultLocale)
  if (unanswered.length)
    add(
      'recommendation',
      'Search Strategy',
      `No page answers ${unanswered.length === 1 ? 'this question clients ask' : `${unanswered.length} questions clients ask`}: ${unanswered
        .slice(0, 5)
        .map((q) => `“${q}”`)
        .join(
          ', ',
        )}${unanswered.length > 5 ? ' and more' : ''}. Answer each in a Key answer or Questions and answers section.`,
      profileAdmin,
    )
  const missingAlt = input.media.filter((m) => !m.decorative && !m.alt?.trim())
  if (missingAlt.length)
    add(
      'warning',
      'Media',
      `${missingAlt.length} image(s) have no description and are not marked decorative.`,
      '/admin/collections/media',
    )
  if (input.theme) {
    // The dark colours too, when the site offers them.
    const sets = [{ label: '', checks: contrastChecks(input.theme) }]
    if (offersDark(input.theme))
      sets.push({
        label: ' (dark)',
        checks: contrastChecks(
          (input.theme.dark as Record<string, unknown> | undefined) ?? {},
          darkTokenDefaults,
        ),
      })
    for (const { label, checks } of sets)
      for (const check of checks.filter((c) => !c.pass))
        add(
          'warning',
          'Theme',
          `${check.use}${label}: contrast ${check.ratio.toFixed(1)}:1 is below ${check.min}:1, so some visitors will struggle to read it.`,
          '/admin/globals/theme',
        )
  }
  const counts = { blocker: 0, warning: 0, recommendation: 0 }
  for (const f of findings) counts[f.level]++
  const order = { blocker: 0, warning: 1, recommendation: 2 }
  findings.sort((a, b) => order[a.level] - order[b.level])
  return {
    generatedAt: new Date().toISOString(),
    score: Math.max(0, 100 - counts.blocker * 20 - counts.warning * 4 - counts.recommendation),
    counts,
    findings,
    pages: pages.sort((a, b) => a.score - b.score || a.target.localeCompare(b.target)),
    issues: {
      broken,
      unanswered,
      missingAlt: missingAlt.length,
      thin,
      paths: [...paths.keys()],
    },
  }
}
