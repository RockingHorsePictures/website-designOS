import type { Payload, TypedUser } from 'payload'
import { auditSite, type SiteAuditInput } from './site-audit'
import { contentCollections } from './urls'

// Reads the editable workspace as `user` (normal access rules apply) and audits it. Without a
// user (the scheduled check, src/lib/health-runs.ts) it reads everything.
export async function loadSiteAudit(payload: Payload, user: TypedUser | null) {
  return auditSite(await loadAuditInput(payload, user))
}

// What the audit reads; the daily run also uses it for search gaps (src/lib/search-run.ts).
export async function loadAuditInput(
  payload: Payload,
  user: TypedUser | null,
): Promise<SiteAuditInput> {
  const access = user ? { user, overrideAccess: false } : { overrideAccess: true }
  const options = { ...access, depth: 0, pagination: false } as const
  const documents = Object.fromEntries(
    await Promise.all(
      contentCollections.map(async (collection) => [
        collection,
        (await payload.find({ collection, draft: true, ...options })).docs,
      ]),
    ),
  ) as SiteAuditInput['documents']
  const [navigation, settings, searchProfile, theme, media, redirects] = await Promise.all([
    payload.findGlobal({ slug: 'navigation', ...access, depth: 0 }),
    payload.findGlobal({ slug: 'site-settings', ...access, depth: 0 }),
    payload.findGlobal({ slug: 'search-profile', ...access, depth: 0 }),
    payload.findGlobal({ slug: 'theme', ...access, depth: 0 }),
    payload.find({
      collection: 'media',
      select: { alt: true, decorative: true, filename: true },
      ...options,
    }),
    payload.find({ collection: 'redirects', select: { from: true, to: true }, ...options }),
  ])
  return {
    documents,
    navigation,
    settings: settings as unknown as Record<string, unknown>,
    searchProfile: searchProfile as unknown as Record<string, unknown>,
    theme: theme as unknown as Record<string, unknown>,
    media: media.docs,
    redirects: redirects.docs,
  }
}
