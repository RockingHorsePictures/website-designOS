import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type {
  CollectionConfig,
  Field,
  GlobalConfig,
  Payload,
  PayloadRequest,
  TypedUser,
} from 'payload'
import { compositionSections, sectionLabel, sectionPrefix } from '../cms/section-locks'
import { slotsOf } from '../editor/registry/schema'
import { auditRetentionDays } from './audit'
import { canPublish } from './roles'
import { lexicalText } from './site-search'

// Activity (Admin → Activity): every change a person makes to the site's content and settings, with
// readable before and after values, for editors and administrators. Changes by AI connections have
// their own view with Undo (Overview → Changes by AI), security events are in the audit log, and
// enquiries and accounts are not recorded here. Each entry is written in the same transaction as
// the change, so it exists exactly when the change does. Entries are kept for 12 months.

export type ActivityChange = { field: string; before?: string; after?: string; hidden?: boolean }
export type ActivityEntry = {
  id: number
  at: string
  actor: string
  actorRole: string | null
  action: 'created' | 'changed' | 'deleted'
  collection: string | null
  global: string | null
  docId: string | null
  title: string | null
  locale: string | null
  changes: ActivityChange[]
}

// Not recorded: accounts, enquiries (personal data) and the system's own records.
const unrecorded = new Set([
  'users',
  'form-submissions',
  'audit-log',
  'ai-usage',
  'session-details',
  'site-releases',
  'site-health-runs',
])
// Record-keeping that changes on every save, and file details derived from the upload.
const ignored = new Set([
  'id',
  'createdAt',
  'updatedAt',
  '_status',
  'sizes',
  'url',
  'thumbnailURL',
  'filesize',
  'mimeType',
  'width',
  'height',
  'prefix',
  'folder',
  'notificationsSeenAt',
  'tourCompletedAt',
])
// Changes shown without their values.
const secret = /password|secret|token|apikey/i
const maxChanges = 40
const maxValue = 300
const stateNames: Record<string, string> = {
  default: 'Editable',
  approved: 'Approved',
  locked: 'Locked',
}

const words = (name: string) =>
  name
    .replace(/^_/, '')
    .split(/(?=[A-Z])|[_-]/)
    .join(' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase())
const fieldLabel = (field: Field & { name: string }) =>
  'label' in field && typeof field.label === 'string' ? field.label : words(field.name)
const clip = (text: string) => (text.length > maxValue ? `${text.slice(0, maxValue - 1)}…` : text)
const sectionMark = '\u0000section'
const hiddenMark = '\u0000hidden'
// Tells a changed secret from an unchanged one without keeping it (compared in memory only).
const fingerprint = (value: unknown) => {
  let hash = 5381
  for (const char of JSON.stringify(value)) hash = ((hash << 5) + hash + char.charCodeAt(0)) | 0
  return String(hash)
}
const join = (prefix: string, label: string) => (prefix ? `${prefix} › ${label}` : label)

function scalar(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined
  if (typeof value === 'string') return clip(value)
  if (typeof value === 'number' || typeof value === 'boolean')
    return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)
  return undefined
}
// A link to another record: "#12", or "media #12" when it could be one of several kinds.
function reference(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value !== 'object') return `#${String(value)}`
  const ref = value as { relationTo?: unknown; value?: unknown; id?: unknown }
  if (typeof ref.relationTo === 'string') {
    const inner =
      ref.value && typeof ref.value === 'object' ? (ref.value as { id?: unknown }).id : ref.value
    return `${ref.relationTo} #${String(inner)}`
  }
  return ref.id === undefined ? undefined : `#${String(ref.id)}`
}

// Any value without a field definition (page sections' settings): its text and numbers by key.
function loose(value: unknown, path: string, out: Map<string, string>) {
  const leaf = scalar(value)
  if (leaf !== undefined) {
    if (!(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value))) out.set(path, leaf)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => loose(item, join(path, String(i + 1)), out))
    return
  }
  if (value && typeof value === 'object') {
    if ((value as { root?: { type?: unknown } }).root?.type === 'root') {
      const text = lexicalText(value)
      if (text) out.set(path, clip(text))
      return
    }
    for (const [key, item] of Object.entries(value)) {
      if (key === 'id' || ignored.has(key)) continue
      loose(item, join(path, words(key)), out)
    }
  }
}

function composition(value: unknown, path: string, out: Map<string, string>) {
  compositionSections(value).forEach((section, i) => {
    // Keyed by the section's id (named in describeChanges), so a new heading isn't a new section.
    const id = typeof section?.props?.id === 'string' ? section.props.id : `#${i}`
    const label = join(path, `\u0001${id}\u0001`)
    const props = { ...(section?.props || {}) }
    delete props.id
    // Containers hold their inner sections, listed on their own.
    for (const key of slotsOf(section?.type)) delete props[key]
    out.set(label, sectionMark)
    loose(props, label, out)
  })
}

function flatten(
  fields: Field[],
  data: Record<string, unknown>,
  path: string,
  out: Map<string, string>,
) {
  for (const field of fields) {
    if (field.type === 'ui') continue
    if (!('name' in field) || !field.name) {
      if (field.type === 'tabs')
        for (const tab of field.tabs) {
          if ('name' in tab && tab.name)
            flatten(
              tab.fields,
              (data[tab.name] || {}) as Record<string, unknown>,
              join(path, tab.name),
              out,
            )
          else flatten(tab.fields, data, path, out)
        }
      else if ('fields' in field) flatten(field.fields, data, path, out)
      continue
    }
    const name = field.name
    if (ignored.has(name) || name === 'protection' || field.admin?.hidden) continue
    const value = data[name]
    const label = join(path, fieldLabel(field as Field & { name: string }))
    if (secret.test(name)) {
      if (value !== undefined && value !== null && value !== '')
        out.set(label, hiddenMark + fingerprint(value))
      continue
    }
    switch (field.type) {
      case 'richText': {
        const text = lexicalText(value)
        if (text) out.set(label, clip(text))
        break
      }
      case 'json':
        if (name === 'composition') composition(value, label, out)
        else if (value !== null && value !== undefined) out.set(label, clip(JSON.stringify(value)))
        break
      case 'group':
        if (value && typeof value === 'object')
          flatten(field.fields, value as Record<string, unknown>, label, out)
        break
      case 'array':
        if (Array.isArray(value))
          value.forEach((row, i) =>
            flatten(
              field.fields,
              (row || {}) as Record<string, unknown>,
              join(label, String(i + 1)),
              out,
            ),
          )
        break
      case 'blocks':
        if (Array.isArray(value))
          value.forEach((row, i) => {
            const block = field.blocks.find(
              (b) => b.slug === (row as { blockType?: string })?.blockType,
            )
            if (block)
              flatten(
                block.fields,
                row as Record<string, unknown>,
                join(
                  label,
                  `${i + 1} ${typeof block.labels?.singular === 'string' ? block.labels.singular : block.slug}`,
                ),
                out,
              )
          })
        break
      case 'relationship':
      case 'upload': {
        const list = Array.isArray(value)
          ? value
          : value === null || value === undefined
            ? []
            : [value]
        const shown = list.map(reference).filter(Boolean).join(', ')
        if (shown) out.set(label, shown)
        break
      }
      case 'select':
      case 'radio': {
        const options = field.options.map((o) =>
          typeof o === 'string' ? { value: o, label: o } : o,
        )
        const name = (v: unknown) => {
          const option = options.find((o) => o.value === v)
          return option && typeof option.label === 'string' ? option.label : scalar(v)
        }
        const shown = (Array.isArray(value) ? value : [value]).map(name).filter(Boolean).join(', ')
        if (shown) out.set(label, shown)
        break
      }
      case 'point':
        if (Array.isArray(value)) out.set(label, value.join(', '))
        break
      default: {
        const leaf = scalar(value)
        if (leaf !== undefined) out.set(label, leaf)
      }
    }
  }
}

// Approvals and locks, by field or section name.
function policies(fields: Field[], doc: Record<string, unknown>, out: Map<string, string>) {
  const protection = (doc.protection || {}) as Record<string, { state?: string }>
  const labels = new Map<string, string>()
  const collect = (list: Field[]) => {
    for (const field of list) {
      if ('name' in field && field.name && field.type !== 'ui')
        labels.set(field.name, fieldLabel(field as Field & { name: string }))
      else if (field.type === 'tabs') field.tabs.forEach((tab) => collect(tab.fields))
      else if ('fields' in field) collect(field.fields)
    }
  }
  collect(fields)
  const sections = compositionSections(doc.composition)
  for (const [key, policy] of Object.entries(protection)) {
    const state = stateNames[policy?.state || 'default'] || policy?.state
    if (!state || state === 'Editable') continue
    const label = key.startsWith(sectionPrefix)
      ? sectionLabel(sections.find((s) => String(s?.props?.id) === key.slice(sectionPrefix.length)))
      : labels.get(key) || words(key)
    out.set(join('Approvals & locks', label), state)
  }
}

export function readable(fields: Field[], doc: Record<string, unknown> | null | undefined) {
  const out = new Map<string, string>()
  if (!doc) return out
  flatten(fields, doc, '', out)
  policies(fields, doc, out)
  return out
}

// What changed between two saves, field by field, as short text.
export function describeChanges(
  fields: Field[],
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): ActivityChange[] {
  const a = readable(fields, before)
  const b = readable(fields, after)
  const out: ActivityChange[] = []
  for (const key of [...new Set([...b.keys(), ...a.keys()])]) {
    const was = a.get(key)
    const now = b.get(key)
    if (was === now) continue
    // A section's own row only marks it being added or removed.
    if (was === sectionMark || now === sectionMark) {
      out.push({
        field: key,
        ...(was ? { before: 'Section' } : {}),
        ...(now ? { after: 'Section' } : {}),
      })
      continue
    }
    if (was?.startsWith(hiddenMark) || now?.startsWith(hiddenMark)) {
      out.push({ field: key, hidden: true })
      continue
    }
    out.push({
      field: key,
      ...(was !== undefined ? { before: was } : {}),
      ...(now !== undefined ? { after: now } : {}),
    })
  }
  // A new or removed section: its settings are listed under it only when it changed in place.
  const sections = out
    .filter((c) => c.before === 'Section' || c.after === 'Section')
    .map((c) => c.field)
  const names = new Map<string, string>()
  for (const doc of [before, after])
    compositionSections(doc?.composition).forEach((section, i) =>
      names.set(
        typeof section?.props?.id === 'string' ? section.props.id : `#${i}`,
        sectionLabel(section),
      ),
    )
  return out
    .filter((c) => !sections.some((s) => c.field !== s && c.field.startsWith(`${s} › `)))
    .map((c) => ({
      ...c,
      field: c.field.replace(/\u0001([^\u0001]*)\u0001/g, (_, id) => names.get(id) || 'Section'),
    }))
    .slice(0, maxChanges)
}

const adapter = (payload: Payload) => payload.db as unknown as PostgresAdapter
async function dbOf(req: PayloadRequest) {
  const tx = await req.transactionID
  return tx ? adapter(req.payload).sessions[tx].db : adapter(req.payload).drizzle
}
const person = (user: unknown): user is TypedUser & { email: string; role?: string } =>
  Boolean(
    user &&
    (user as { collection?: string }).collection === 'users' &&
    (user as { role?: string }).role !== 'ai',
  )
export const titleOf = (doc: Record<string, unknown> | null | undefined, fallback = '') =>
  String(
    doc?.title || doc?.name || doc?.label || doc?.alt || doc?.filename || doc?.from || fallback,
  )
const pruneEvery = 60 * 60 * 1000
let lastPrune = 0

async function write(
  req: PayloadRequest,
  entry: {
    action: ActivityEntry['action']
    collection?: string
    global?: string
    id?: unknown
    title: string
    changes?: ActivityChange[]
  },
) {
  const user = req.user as unknown as { email: string; role?: string }
  const locale = typeof req.locale === 'string' && req.locale !== 'all' ? req.locale : null
  const db = await dbOf(req)
  await db.execute(sql`INSERT INTO designos_activity
    (actor, actor_role, action, collection, global, doc_id, title, locale, changes)
    VALUES (${user.email}, ${user.role ?? null}, ${entry.action}, ${entry.collection ?? null},
      ${entry.global ?? null}, ${entry.id === undefined ? null : String(entry.id)},
      ${entry.title.slice(0, 200)}, ${locale}, ${JSON.stringify(entry.changes || [])}::jsonb)`)
  if (Date.now() - lastPrune > pruneEvery) {
    lastPrune = Date.now()
    await db.execute(
      sql`DELETE FROM designos_activity WHERE at < now() - make_interval(days => ${auditRetentionDays})`,
    )
  }
}

const secretsKey = (slug: string, id: unknown) => `designosActivitySecrets:${slug}:${String(id)}`
// Top-level secret fields given a new value in this save, by label.
function typedSecrets(fields: Field[], data: Record<string, unknown> | undefined) {
  const out: string[] = []
  const visit = (list: Field[]) => {
    for (const field of list) {
      if ('name' in field && field.name && field.type !== 'ui') {
        const value = data?.[field.name]
        if (secret.test(field.name) && typeof value === 'string' && value !== '')
          out.push(fieldLabel(field as Field & { name: string }))
      } else if (field.type === 'tabs') {
        for (const tab of field.tabs) if (!('name' in tab && tab.name)) visit(tab.fields)
      } else if ('fields' in field) visit(field.fields)
    }
  }
  visit(fields)
  return out
}

// The record's history, beside its save controls (src/editor/WorkspaceLinks.tsx).
const activityLink = '/src/editor/WorkspaceLinks#RecordActivityLink'

export function recordCollectionActivity(collection: CollectionConfig): CollectionConfig {
  if (unrecorded.has(collection.slug)) return collection
  return {
    ...collection,
    admin: {
      ...collection.admin,
      components: {
        ...collection.admin?.components,
        edit: {
          ...collection.admin?.components?.edit,
          beforeDocumentControls: [
            ...(collection.admin?.components?.edit?.beforeDocumentControls || []),
            activityLink,
          ],
        },
      },
    },
    hooks: {
      ...collection.hooks,
      beforeChange: [
        ...(collection.hooks?.beforeChange || []),
        // Passwords read back empty, so a new one is noted as it arrives (never its value).
        ({ data, originalDoc, req }) => {
          if (originalDoc?.id !== undefined)
            req.context[secretsKey(collection.slug, originalDoc.id)] = typedSecrets(
              collection.fields,
              data,
            )
          return data
        },
      ],
      afterChange: [
        ...(collection.hooks?.afterChange || []),
        async ({ doc, previousDoc, operation, req }) => {
          if (!person(req.user)) return doc
          const target = {
            collection: collection.slug,
            id: doc.id,
            title: titleOf(doc, `#${doc.id}`),
          }
          if (operation === 'create') await write(req, { action: 'created', ...target })
          else {
            const typed = (req.context[secretsKey(collection.slug, doc.id)] || []) as string[]
            const changes = describeChanges(collection.fields, previousDoc, doc)
            for (const field of typed)
              if (!changes.some((c) => c.field === field)) changes.push({ field, hidden: true })
            if (changes.length) await write(req, { action: 'changed', ...target, changes })
          }
          return doc
        },
      ],
      afterDelete: [
        ...(collection.hooks?.afterDelete || []),
        async ({ doc, id, req }) => {
          if (person(req.user))
            await write(req, {
              action: 'deleted',
              collection: collection.slug,
              id,
              title: titleOf(doc, `#${id}`),
            })
        },
      ],
    },
  }
}

export function recordGlobalActivity(global: GlobalConfig): GlobalConfig {
  return {
    ...global,
    admin: {
      ...global.admin,
      components: {
        ...global.admin?.components,
        elements: {
          ...global.admin?.components?.elements,
          beforeDocumentControls: [
            ...(global.admin?.components?.elements?.beforeDocumentControls || []),
            activityLink,
          ],
        },
      },
    },
    hooks: {
      ...global.hooks,
      afterChange: [
        ...(global.hooks?.afterChange || []),
        async ({ doc, previousDoc, req }) => {
          if (!person(req.user)) return doc
          const changes = describeChanges(global.fields, previousDoc, doc)
          if (changes.length)
            await write(req, {
              action: 'changed',
              global: global.slug,
              title: typeof global.label === 'string' ? global.label : words(global.slug),
              changes,
            })
          return doc
        },
      ],
    },
  }
}

export type ActivityQuery = {
  collection?: string
  id?: string
  global?: string
  actor?: string
  before?: number
  limit?: number
}

// Editors and administrators read the activity log; nobody writes to it except the hooks above.
export async function listActivity(payload: Payload, user: TypedUser | null, query: ActivityQuery) {
  if (!user || !canPublish(user)) return null
  const limit = Math.min(Math.max(query.limit || 50, 1), 100)
  const conditions = [sql`true`]
  if (query.collection) conditions.push(sql`collection = ${query.collection}`)
  if (query.id) conditions.push(sql`doc_id = ${query.id}`)
  if (query.global) conditions.push(sql`global = ${query.global}`)
  if (query.actor) conditions.push(sql`actor = ${query.actor}`)
  if (query.before) conditions.push(sql`id < ${query.before}`)
  const where = sql.join(conditions, sql` AND `)
  const { rows } = await adapter(payload).drizzle.execute(
    sql`SELECT id, at, actor, actor_role, action, collection, global, doc_id, title, locale, changes
      FROM designos_activity WHERE ${where} ORDER BY id DESC LIMIT ${limit + 1}`,
  )
  const entries = (rows as Record<string, unknown>[]).slice(0, limit).map(
    (row): ActivityEntry => ({
      id: Number(row.id),
      at: new Date(String(row.at)).toISOString(),
      actor: String(row.actor),
      actorRole: (row.actor_role as string) || null,
      action: row.action as ActivityEntry['action'],
      collection: (row.collection as string) || null,
      global: (row.global as string) || null,
      docId: (row.doc_id as string) || null,
      title: (row.title as string) || null,
      locale: (row.locale as string) || null,
      changes: (row.changes as ActivityChange[]) || [],
    }),
  )
  const { rows: people } = await adapter(payload).drizzle.execute(
    sql`SELECT DISTINCT actor FROM designos_activity ORDER BY actor LIMIT 200`,
  )
  return {
    entries,
    next: rows.length > limit ? entries[entries.length - 1].id : null,
    people: (people as { actor: string }[]).map((p) => p.actor),
  }
}
