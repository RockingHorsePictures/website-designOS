import type { Payload } from 'payload'
import { editableFields, type Policies } from '../cms/protection'
import { compositionSections, sectionLabel, sectionPrefix } from '../cms/section-locks'
import { recordName } from './audit'
import { defaultLocale } from './locales'

// Everything locked on the site, record by record, with any unlock requests still waiting
// (src/editor/LockedContent.tsx). A request counts until the lock is removed or set again.
export type LockedEntry = {
  name: string
  label: string
  section: boolean
  by?: string
  at?: string
  requests: { by: string; at: string }[]
}
export type LockedRecord = { title: string; href: string; composer?: string; locks: LockedEntry[] }

const lockedIn = (protection: unknown) =>
  Object.entries((protection || {}) as Policies).filter(([, policy]) => policy?.state === 'locked')

// Any language's sections: a lock names the section wherever it is.
function findSection(composition: unknown, id: string) {
  const versions =
    composition && typeof composition === 'object' && !('content' in composition)
      ? Object.values(composition)
      : [composition]
  for (const version of versions) {
    const found = compositionSections(version).find((section) => String(section?.props?.id) === id)
    if (found) return found
  }
  return undefined
}

export async function lockedContent(payload: Payload): Promise<LockedRecord[]> {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString()
  const asked = await payload.find({
    collection: 'audit-log',
    where: { action: { equals: 'unlock-requested' }, createdAt: { greater_than: since } },
    sort: '-createdAt',
    limit: 500,
    depth: 0,
    overrideAccess: true,
  })
  const requests = new Map<string, { by: string; at: string }[]>()
  for (const entry of asked.docs) {
    const field = (entry.detail as { field?: unknown } | null)?.field
    if (typeof field !== 'string') continue
    const key = `${entry.targetCollection}:${entry.targetId ?? ''}:${field}`
    requests.set(key, [
      ...(requests.get(key) || []),
      { by: entry.actorEmail || 'Someone', at: entry.createdAt },
    ])
  }
  const entries = (
    target: string,
    protection: unknown,
    fields: ReturnType<typeof editableFields>,
    composition: unknown,
  ): LockedEntry[] =>
    lockedIn(protection).map(([name, policy]) => {
      const section = name.startsWith(sectionPrefix)
      return {
        name,
        section,
        label: section
          ? sectionLabel(findSection(composition, name.slice(sectionPrefix.length)))
          : fields.find((field) => field.name === name)?.label || name,
        by: policy.by,
        at: policy.at,
        // Only requests made since this lock was set.
        requests: (requests.get(`${target}:${name}`) || []).filter(
          (request) => !policy.at || request.at >= policy.at,
        ),
      }
    })

  const records: LockedRecord[] = []
  for (const collection of payload.config.collections) {
    if (!collection.fields.some((field) => 'name' in field && field.name === 'protection')) continue
    const found = await payload.find({
      collection: collection.slug as 'pages',
      draft: true,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      select: { protection: true } as never,
    })
    for (const { id, protection } of found.docs as { id: number; protection?: unknown }[]) {
      if (!lockedIn(protection).length) continue
      const doc = (await payload.findByID({
        collection: collection.slug as 'pages',
        id,
        draft: true,
        depth: 0,
        locale: 'all',
        overrideAccess: true,
      })) as unknown as Record<string, unknown>
      const local = (value: unknown) =>
        value && typeof value === 'object' && defaultLocale in value
          ? (value as Record<string, unknown>)[defaultLocale]
          : value
      const titled = Object.fromEntries(
        Object.entries(doc).map(([key, value]) => [key, local(value)]),
      )
      const composable = collection.slug === 'pages' || collection.slug === 'blocks'
      records.push({
        title: recordName(collection, titled, id).replace(/^./, (first) => first.toUpperCase()),
        href: `/admin/collections/${collection.slug}/${id}`,
        composer: composable
          ? `/editor/${id}${collection.slug === 'blocks' ? '?collection=blocks' : ''}`
          : undefined,
        locks: entries(
          `${collection.slug}:${id}`,
          protection,
          editableFields(collection.fields),
          doc.composition,
        ),
      })
    }
  }
  for (const global of payload.config.globals) {
    if (!global.fields.some((field) => 'name' in field && field.name === 'protection')) continue
    const doc = (await payload.findGlobal({
      slug: global.slug as 'theme',
      depth: 0,
      overrideAccess: true,
    })) as unknown as Record<string, unknown>
    if (!lockedIn(doc.protection).length) continue
    records.push({
      title: typeof global.label === 'string' ? global.label : global.slug,
      href: `/admin/globals/${global.slug}`,
      locks: entries(`global:${global.slug}:`, doc.protection, editableFields(global.fields), null),
    })
  }
  return records
}
