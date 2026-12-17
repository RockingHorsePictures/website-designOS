import type { TeamMember } from '@/payload-types'
import type { ContentCollection } from './urls'

// When the page was last updated and who last reviewed it, for visitors. "Last updated" shows on
// posts (when changed after the day they were published), services, case studies and pages that
// turn it on; the review whenever a person has signed one off (src/cms/fields/shared.ts).
const day = (iso: string) => iso.slice(0, 10)
export function freshnessOf(
  doc: Record<string, unknown> & { updatedAt?: string | null },
  collection: ContentCollection,
  published?: string | null,
) {
  const updatedAt = doc.updatedAt || null
  const shows =
    collection === 'services' ||
    collection === 'case-studies' ||
    (collection === 'pages' && doc.showLastUpdated === true) ||
    (collection === 'posts' && !!published && !!updatedAt && day(updatedAt) > day(published))
  const person = doc.reviewedBy
  const reviewed =
    typeof doc.lastReviewed === 'string' && person && typeof person === 'object'
      ? { date: doc.lastReviewed, person: person as Pick<TeamMember, 'name' | 'slug'> }
      : null
  return { updated: shows ? updatedAt : null, reviewed }
}
