// A page's score for search (SEO), answers (AEO) and trust with AI assistants (GEO), from the page
// check's findings (src/lib/quality.ts), and where each finding is fixed. Pure: used by the page
// check panel, Site health and tests.
import type { Finding } from './quality'

export type Area = 'seo' | 'aeo' | 'geo'
export const areas: { key: Area; label: string; description: string }[] = [
  {
    key: 'seo',
    label: 'Search',
    description: 'Found and shown well by search engines: titles, descriptions, headings, links.',
  },
  {
    key: 'aeo',
    label: 'Answers',
    description: 'Questions answered plainly, so search and AI assistants can quote the page.',
  },
  {
    key: 'geo',
    label: 'Trust',
    description: 'Claims backed by approved facts and sources, in your own words.',
  },
]

const answerSections = /\((KeyAnswer|FAQ|Comparison|Summary)\)/
const trustSections = /\((Citation|Sources)\)/
export function areaOf(finding: Pick<Finding, 'field' | 'message'>): Area {
  const { field, message } = finding
  if (field === 'seo.questions' || answerSections.test(message)) return 'aeo'
  if (field === 'evidence' || trustSections.test(message)) return 'geo'
  if (field === 'content' && /claim|“[^”]+”, not/i.test(message)) return 'geo'
  return 'seo'
}

// Each blocker costs 25 points, each warning 10 and each suggestion 4, in its own area; the
// overall score counts them all. Nothing found scores 100.
const cost: Record<Finding['level'], number> = { blocker: 25, warning: 10, recommendation: 4 }
const scoreOf = (findings: Pick<Finding, 'level'>[]) =>
  Math.max(0, 100 - findings.reduce((sum, f) => sum + cost[f.level], 0))
export type PageScore = { score: number; areas: Record<Area, number> }
export function pageScore(findings: Pick<Finding, 'level' | 'field' | 'message'>[]): PageScore {
  return {
    score: scoreOf(findings),
    areas: {
      seo: scoreOf(findings.filter((f) => areaOf(f) === 'seo')),
      aeo: scoreOf(findings.filter((f) => areaOf(f) === 'aeo')),
      geo: scoreOf(findings.filter((f) => areaOf(f) === 'geo')),
    },
  }
}

// Where a finding is fixed: a field on the edit screen (its path, as Payload names the field's
// element `field-<path with __>`), or the page composer for sections. Null when no one field fits.
export function fixTarget(
  field: string,
  collection: string,
): { kind: 'field'; path: string } | { kind: 'composer' } | null {
  if (field === 'composition') return collection === 'pages' ? { kind: 'composer' } : null
  if (field === 'content' || field === 'site' || field === 'demo') return null
  return { kind: 'field', path: field }
}
export const fieldElementId = (path: string) => `field-${path.replace(/\./g, '__')}`
// A link that opens the record and goes to the field (src/editor/FixLink.tsx reads `fix`).
export function fixHref(admin: string, field: string, collection: string) {
  const target = fixTarget(field, collection)
  const id = admin.split('/').pop()
  if (target?.kind === 'composer' && id) return `/editor/${id}`
  if (target?.kind === 'field') return `${admin}?fix=${encodeURIComponent(target.path)}`
  return admin
}
