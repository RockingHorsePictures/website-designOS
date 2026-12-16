import type { Field, Payload, PayloadRequest } from 'payload'
import { referencedCollection } from './content-transfer/remap'
import { enabledLocales } from './locales'
import { compositionSections, sectionLabel, sectionPrefix } from '../cms/section-locks'

// Locked content and the records it shows. A locked field keeps its own value, but a page also
// shows records it only refers to: its images, a reusable block, a form, the team members or
// services in a section. Those records are part of what the owner locked. This finds, for one such
// record, the locked fields that show it.
//
// Only records shown inline count. Pages, posts and categories that locked content merely links to
// are not frozen by the link (locking the navigation must not freeze every page).
export const inlineCollections = [
  'media',
  'fonts',
  'blocks',
  'forms',
  'team-members',
  'services',
  'case-studies',
  'clients',
  'approved-facts',
] as const

type Ref = string // `${collection}:${id}`
const key = (collection: string, id: unknown) => `${collection}:${String(id)}`
const idOf = (v: unknown) =>
  typeof v === 'number' || (typeof v === 'string' && v)
    ? v
    : v && typeof v === 'object' && 'id' in v
      ? (v as { id: unknown }).id
      : null

// References inside free-form JSON: section compositions, rich text, Puck data. Media objects
// ({ image, alt, decorative }), props named after a collection (`memberIds`, `formId`) and
// relationship nodes ({ relationTo, value }).
function jsonRefs(value: unknown, collections: string[], out: Set<Ref>) {
  if (Array.isArray(value)) return value.forEach((v) => jsonRefs(v, collections, out))
  if (!value || typeof value !== 'object') return
  const v = value as Record<string, unknown>
  if (typeof v.relationTo === 'string' && v.value !== undefined) {
    const id = idOf(v.value)
    if (id !== null) out.add(key(v.relationTo, id))
  }
  if ('image' in v && 'decorative' in v)
    for (const image of [v.image, v.phoneImage])
      if (idOf(image) !== null) out.add(key('media', idOf(image)))
  for (const [prop, item] of Object.entries(v)) {
    const collection = /Ids?$/.test(prop) ? referencedCollection(prop, collections) : null
    if (collection && prop.endsWith('Ids') && Array.isArray(item))
      item.filter((n) => typeof n === 'number').forEach((n) => out.add(key(collection, n)))
    else if (collection && prop.endsWith('Id') && typeof item === 'number')
      out.add(key(collection, item))
    else if (item && typeof item === 'object') jsonRefs(item, collections, out)
  }
}

// References held by one field's value, following the field's own schema.
export function fieldRefs(
  field: Field,
  value: unknown,
  collections: string[],
  out = new Set<Ref>(),
) {
  if (value === null || value === undefined) return out
  if ((field.type === 'upload' || field.type === 'relationship') && 'relationTo' in field) {
    for (const item of [value].flat()) {
      if (Array.isArray(field.relationTo)) {
        const rel = item as { relationTo?: string; value?: unknown }
        if (rel?.relationTo && idOf(rel.value) !== null)
          out.add(key(rel.relationTo, idOf(rel.value)))
      } else if (idOf(item) !== null) out.add(key(field.relationTo as string, idOf(item)))
    }
    return out
  }
  if (field.type === 'json' || field.type === 'richText') {
    jsonRefs(value, collections, out)
    return out
  }
  const nested = (fields: Field[], data: unknown) => {
    if (!data || typeof data !== 'object') return
    for (const child of fields)
      if ('name' in child && child.name)
        fieldRefs(child, (data as Record<string, unknown>)[child.name], collections, out)
      else if ('fields' in child) nested(child.fields, data)
      else if (child.type === 'tabs')
        child.tabs.forEach((tab) =>
          'name' in tab && tab.name
            ? nested(tab.fields, (data as Record<string, unknown>)[tab.name])
            : nested(tab.fields, data),
        )
  }
  if (field.type === 'group') nested(field.fields, value)
  else if (field.type === 'array' && Array.isArray(value))
    value.forEach((row) => nested(field.fields, row))
  else if (field.type === 'blocks' && Array.isArray(value))
    value.forEach((row) => {
      const block = field.blocks.find((b) => b.slug === (row as { blockType?: string })?.blockType)
      if (block) nested(block.fields, row)
    })
  return out
}

// Top-level fields that carry approvals (the same list as the Approvals & locks panel).
function topFields(fields: Field[]): Field[] {
  return fields.flatMap((field) =>
    field.type === 'tabs'
      ? field.tabs.flatMap((tab) => ('name' in tab && tab.name ? [] : topFields(tab.fields)))
      : field.type === 'row' || field.type === 'collapsible'
        ? topFields(field.fields)
        : 'name' in field && field.name
          ? [field]
          : [],
  )
}
// As the Approvals & locks panel names it.
const labelOf = (field: Field) =>
  'label' in field && typeof field.label === 'string'
    ? field.label
    : 'name' in field
      ? field.name
      : ''

export type LockedUse = {
  collection?: string
  global?: string
  id?: number | string
  title: string
  field: string
}

// The locked fields, anywhere on the site, that show this record.
export async function lockedUses(
  payload: Payload,
  target: { collection: string; id: number | string },
  req?: PayloadRequest,
): Promise<LockedUse[]> {
  if (!(inlineCollections as readonly string[]).includes(target.collection)) return []
  const wanted = key(target.collection, target.id)
  const collections = payload.config.collections.map((c) => c.slug)
  const uses: LockedUse[] = []
  const check = (
    fields: Field[],
    doc: Record<string, unknown>,
    where: Omit<LockedUse, 'field'>,
  ) => {
    const policies = (doc.protection || {}) as Record<string, { state?: string }>
    for (const field of topFields(fields))
      if (
        'name' in field &&
        policies[field.name]?.state === 'locked' &&
        fieldRefs(field, doc[field.name], collections).has(wanted)
      )
        uses.push({ ...where, field: labelOf(field) })
    // A locked section covers what it shows, like a locked field.
    for (const [name, policy] of Object.entries(policies)) {
      if (!name.startsWith(sectionPrefix) || policy?.state !== 'locked') continue
      const section = compositionSections(doc.composition).find(
        (item) => String(item?.props?.id) === name.slice(sectionPrefix.length),
      )
      const found = new Set<Ref>()
      if (section) jsonRefs(section, collections, found)
      if (found.has(wanted)) uses.push({ ...where, field: sectionLabel(section) })
    }
  }
  for (const config of payload.config.collections) {
    if (!config.fields.some((f) => 'name' in f && f.name === 'protection')) continue
    // Only records with a locked field are read in full.
    const locked = await payload.find({
      collection: config.slug as 'pages',
      draft: true,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      select: { protection: true } as never,
      req,
    })
    for (const { id, protection } of locked.docs as { id: number; protection?: unknown }[]) {
      if (!JSON.stringify(protection || {}).includes('"locked"')) continue
      if (config.slug === target.collection && String(id) === String(target.id)) continue
      const doc = (await payload.findByID({
        collection: config.slug as 'pages',
        id,
        draft: true,
        depth: 0,
        overrideAccess: true,
        req,
      })) as unknown as Record<string, unknown>
      const title = String(doc.title || doc.name || doc.statement || doc.filename || `#${id}`)
      check(config.fields, doc, { collection: config.slug, id, title })
    }
  }
  for (const config of payload.config.globals) {
    if (!config.fields.some((f) => 'name' in f && f.name === 'protection')) continue
    const doc = (await payload.findGlobal({
      slug: config.slug as 'theme',
      depth: 0,
      overrideAccess: true,
      req,
    })) as unknown as Record<string, unknown>
    if (!JSON.stringify(doc.protection || {}).includes('"locked"')) continue
    const title = typeof config.label === 'string' ? config.label : config.slug
    check(config.fields, doc, { global: config.slug, title })
  }
  return uses
}

export const describeUses = (uses: LockedUse[]) =>
  uses
    .slice(0, 3)
    .map((u) => `${u.title} → ${u.field}`)
    .join('; ') + (uses.length > 3 ? ` and ${uses.length - 3} more` : '')

// Records that never show content: logs, accounts, counters and Payload's own. Saved releases are
// left out too: they keep their own copies of what they show (see keepReleasedFiles).
const notContent = (slug: string) =>
  slug.startsWith('payload-') ||
  ['audit-log', 'session-details', 'users', 'ai-usage', 'site-releases'].includes(slug)

// Every saved record and setting, in each of the site's languages, that refers to this record: an
// image in a section, a reusable block on a page, a form an enquiry came from. Deleting it would
// leave those pointing at nothing. Reads the latest drafts; saved releases keep their own copies of
// files.
export async function allUses(
  payload: Payload,
  target: { collection: string; id: number | string },
  req?: PayloadRequest,
): Promise<LockedUse[]> {
  const wanted = key(target.collection, target.id)
  const collections = payload.config.collections.map((c) => c.slug)
  const settings = await payload.findGlobal({
    slug: 'site-settings',
    depth: 0,
    overrideAccess: true,
    req,
  })
  const locales = payload.config.localization
    ? enabledLocales(settings as { languages?: unknown })
    : [undefined]
  const found = new Map<string, LockedUse>()
  // Named as in the default language (read first): a translation may not have a title yet.
  const titles = new Map<string, string>()
  const check = (
    fields: Field[],
    doc: Record<string, unknown>,
    where: Omit<LockedUse, 'field'>,
  ) => {
    for (const field of topFields(fields))
      if ('name' in field && fieldRefs(field, doc[field.name], collections).has(wanted)) {
        const use = { ...where, field: labelOf(field) }
        found.set(`${where.collection ?? where.global}:${where.id ?? ''}:${use.field}`, use)
      }
  }
  for (const locale of locales) {
    for (const config of payload.config.collections) {
      if (notContent(config.slug)) continue
      const { docs } = await payload.find({
        collection: config.slug as 'pages',
        draft: true,
        depth: 0,
        pagination: false,
        overrideAccess: true,
        ...(locale ? { locale: locale as 'en', fallbackLocale: false } : {}),
        req,
      } as never)
      for (const doc of docs as unknown as Record<string, unknown>[]) {
        if (config.slug === target.collection && String(doc.id) === String(target.id)) continue
        const named = doc.title || doc.name || doc.statement || doc.filename
        const at = key(config.slug, doc.id)
        if (named && !titles.has(at)) titles.set(at, String(named))
        const title = titles.get(at) || `#${doc.id}`
        check(config.fields, doc, { collection: config.slug, id: doc.id as number, title })
      }
    }
    for (const config of payload.config.globals) {
      const doc = (await payload.findGlobal({
        slug: config.slug as 'theme',
        depth: 0,
        draft: true,
        overrideAccess: true,
        ...(locale ? { locale: locale as 'en', fallbackLocale: false } : {}),
        req,
      } as never)) as unknown as Record<string, unknown>
      const title = typeof config.label === 'string' ? config.label : config.slug
      check(config.fields, doc, { global: config.slug, title })
    }
  }
  return [...found.values()]
}
