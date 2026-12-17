import { previewUser } from '@/lib/cms'
import { siteCMS } from '@/lib/site'
import type { SiteSetting } from '@/payload-types'
import type { OrganisationDetails, PersonSummary } from './metadata'

// The organisation's people and services, for the full Organization entry on the home page
// (founder, employee, knowsAbout: src/lib/search/metadata.ts). Read from the version shown.
export async function organisationDetails(settings: SiteSetting): Promise<OrganisationDetails> {
  const user = await previewUser()
  const cms = await siteCMS()
  const [team, services] = await Promise.all([
    cms.find({
      collection: 'team-members',
      where: { active: { not_equals: false } },
      limit: 200,
      depth: 0,
      overrideAccess: false,
      user,
    }),
    cms.find({
      collection: 'services',
      limit: 100,
      depth: 0,
      draft: Boolean(user),
      overrideAccess: false,
      user,
    }),
  ])
  // Demo records stand in for real people and services: never describe the organisation by them.
  const people: PersonSummary[] = team.docs
    .filter((p) => !p.demo)
    .map((p) => ({ id: p.id, name: p.name, slug: p.slug }))
  const founderIds = new Set(
    (settings.founders ?? []).map((f) => (typeof f === 'object' ? f.id : f)),
  )
  return {
    founders: people.filter((p) => founderIds.has(p.id)),
    employees: people,
    services: services.docs.filter((s) => !s.demo).map((s) => s.title),
  }
}
