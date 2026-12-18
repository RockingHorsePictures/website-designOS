import type { CollectionSlug, Field, GlobalSlug, Payload, TypedUser } from 'payload'
import { APIError } from 'payload'
import { destinationField, signOffField } from '../cms/access'
import { uploadSystemFields, type Policies } from '../cms/protection'
import { sectionKey } from '../cms/section-locks'
import { isTimestamp, skipped } from './admin-search'
import { audit } from './audit'
import type { LocaleCode } from './locales'
import { canEdit } from './roles'

// Find and replace across the site's content (Admin → Find and replace). Only words people read
// change: text, long text, rich text and the text inside page sections. Web addresses, slugs,
// emails, links, sign-offs and visitor-data settings never do. Locked fields and locked sections
// are left as they are and listed, and every change is saved as the person doing it, through the
// same protection rules as any other edit (src/cms/protection.ts), in the workspace: it reaches the
// site with the next Preview and Live. Enquiries, approved facts and redirects are not included.
export const replaceCollections = [
  'pages',
  'posts',
  'services',
  'case-studies',
  'team-members',
  'clients',
  'blocks',
  'categories',
  'forms',
  'media',
] as const satisfies readonly CollectionSlug[]
export const replaceGlobals = [
  'navigation',
  'site-settings',
] as const satisfies readonly GlobalSlug[]
export const maxRecords = 200
const perCollection = 500

export type FindOptions = {
  find: string
  replace: string
  matchCase?: boolean
  wholeWord?: boolean
}
export type Example = { before: string; after: string }
export type FieldPlan = {
  field: string
  label: string
  // Occurrences that will change, and those inside locked sections that won't.
  count: number
  blocked: number
  locked: boolean
  examples: Example[]
}
export type Target = { collection?: string; global?: string; id?: number | string }
export type RecordPlan = {
  target: Target
  key: string
  kind: string
  title: string
  href: string
  updatedAt: string
  fields: FieldPlan[]
}

export function findPattern({
  find,
  matchCase,
  wholeWord,
}: Pick<FindOptions, 'find' | 'matchCase' | 'wholeWord'>) {
  const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const body = wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped
  return new RegExp(body, `gu${matchCase ? '' : 'i'}`)
}

type Context = {
  pattern: RegExp
  replace: string
  count: number
  blocked: number
  examples: Example[]
  isLocked: (sectionID: string) => boolean
}

function replaceText(text: string, ctx: Context, blocked = false): string {
  if (isTimestamp(text)) return text
  ctx.pattern.lastIndex = 0
  const first = ctx.pattern.exec(text)
  if (!first) return text
  ctx.pattern.lastIndex = 0
  let n = 0
  const next = text.replace(ctx.pattern, () => {
    n++
    return ctx.replace
  })
  if (blocked) {
    ctx.blocked += n
    return text
  }
  ctx.count += n
  if (ctx.examples.length < 3) {
    const start = Math.max(0, first.index - 40)
    const cut = (s: string, end: number) =>
      `${start > 0 ? '…' : ''}${s.slice(start, end)}${end < s.length ? '…' : ''}`
    ctx.examples.push({
      before: cut(text, first.index + first[0].length + 40),
      after: cut(next, first.index + ctx.replace.length + 40),
    })
  }
  return next
}

// Text fields that hold words people read, not addresses, keys or settings.
const notWords = /(url|href|email|website|linkedin|phone|slug|path|key|code|id)$/i
function replaceable(field: Field & { name: string }) {
  if (field.type !== 'text' && field.type !== 'textarea') return false
  if (notWords.test(field.name) || uploadSystemFields.includes(field.name)) return false
  if (field.admin?.readOnly || field.admin?.hidden || field.admin?.disabled) return false
  const update = field.access?.update
  return update !== destinationField && update !== signOffField
}

function lexical(node: unknown, ctx: Context): unknown {
  if (!node || typeof node !== 'object') return node
  if (Array.isArray(node)) {
    let changed = false
    const out = node.map((item) => {
      const next = lexical(item, ctx)
      if (next !== item) changed = true
      return next
    })
    return changed ? out : node
  }
  const value = node as Record<string, unknown>
  let out = value
  if (typeof value.text === 'string') {
    const text = replaceText(value.text, ctx)
    if (text !== value.text) out = { ...out, text }
  }
  for (const key of ['root', 'children'] as const) {
    if (!(key in value)) continue
    const next = lexical(value[key], ctx)
    if (next !== value[key]) out = { ...out, [key]: next }
  }
  return out
}

// Page sections: every text prop, except inside sections that are locked (or sit inside one).
function composition(value: unknown, ctx: Context): unknown {
  const content = (value as { content?: unknown } | null)?.content
  if (!Array.isArray(content)) return value
  const visit = (v: unknown, key: string, sections: string[]): unknown => {
    if (skipped.has(key) || /id$/i.test(key)) return v
    if (typeof v === 'string') return replaceText(v, ctx, sections.some(ctx.isLocked))
    if (Array.isArray(v)) {
      let changed = false
      const out = v.map((item) => {
        const next = visit(item, key, sections)
        if (next !== item) changed = true
        return next
      })
      return changed ? out : v
    }
    if (v && typeof v === 'object') {
      const record = v as { type?: unknown; props?: { id?: unknown } }
      const id = typeof record.type === 'string' && typeof record.props?.id === 'string'
      const inner = id ? [...sections, record.props!.id as string] : sections
      let out = v as Record<string, unknown>
      for (const [k, item] of Object.entries(v)) {
        const next = visit(item, k, inner)
        if (next !== item) out = { ...out, [k]: next }
      }
      return out
    }
    return v
  }
  const next = visit(content, 'content', [])
  return next === content ? value : { ...(value as object), content: next }
}

function transform(field: Field, value: unknown, ctx: Context): unknown {
  if (value === null || value === undefined) return value
  switch (field.type) {
    case 'text':
    case 'textarea':
      if (!replaceable(field)) return value
      if (typeof value === 'string') return replaceText(value, ctx)
      if (Array.isArray(value)) {
        const out = value.map((item) => (typeof item === 'string' ? replaceText(item, ctx) : item))
        return out.some((item, i) => item !== value[i]) ? out : value
      }
      return value
    case 'richText':
      return lexical(value, ctx)
    case 'json':
      return field.name === 'composition' ? composition(value, ctx) : value
    case 'group':
      return typeof value === 'object'
        ? fields(field.fields, value as Record<string, unknown>, ctx)
        : value
    case 'array':
      return rows(value, (row) => fields(field.fields, row, ctx))
    case 'blocks':
      return rows(value, (row) => {
        const block = field.blocks.find((b) => b.slug === row.blockType)
        return block ? fields(block.fields, row, ctx) : row
      })
    default:
      return value
  }
}
function rows(value: unknown, map: (row: Record<string, unknown>) => unknown) {
  if (!Array.isArray(value)) return value
  let changed = false
  const out = value.map((row) => {
    if (!row || typeof row !== 'object') return row
    const next = map(row as Record<string, unknown>)
    if (next !== row) changed = true
    return next
  })
  return changed ? out : value
}
function fields(
  config: Field[],
  data: Record<string, unknown>,
  ctx: Context,
): Record<string, unknown> {
  let out = data
  for (const field of config) {
    if (field.type === 'ui') continue
    if ('name' in field && field.name) {
      if (!(field.name in data)) continue
      const next = transform(field, data[field.name], ctx)
      if (next !== data[field.name]) out = { ...out, [field.name]: next }
    } else if (field.type === 'tabs') {
      for (const tab of field.tabs) out = fields(tab.fields, out, ctx)
    } else if ('fields' in field) out = fields(field.fields, out, ctx)
  }
  return out
}

// The record's top-level fields, as approvals and locks name them (editableFields in
// src/cms/protection.ts), with their configs.
function topFields(config: Field[]): (Field & { name: string })[] {
  return config.flatMap((field): (Field & { name: string })[] => {
    if (field.type === 'ui') return []
    if ('name' in field && field.name) return [field as Field & { name: string }]
    if (field.type === 'tabs') return field.tabs.flatMap((tab) => topFields(tab.fields))
    if ('fields' in field) return topFields(field.fields)
    return []
  })
}
const words = (name: string) =>
  name
    .split(/(?=[A-Z])/)
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase())
const label = (field: Field & { name: string }) =>
  'label' in field && typeof field.label === 'string' ? field.label : words(field.name)

// What would change in one record, and the new values to save.
export function planRecord(config: Field[], doc: Record<string, unknown>, options: FindOptions) {
  const policies = (doc.protection || {}) as Policies
  const plans: FieldPlan[] = []
  const changes: Record<string, unknown> = {}
  for (const field of topFields(config)) {
    if (field.name === 'protection' || !(field.name in doc)) continue
    const ctx: Context = {
      pattern: findPattern(options),
      replace: options.replace,
      count: 0,
      blocked: 0,
      examples: [],
      isLocked: (id) => policies[sectionKey(id)]?.state === 'locked',
    }
    const next = transform(field, doc[field.name], ctx)
    if (!ctx.count && !ctx.blocked) continue
    const locked = policies[field.name]?.state === 'locked'
    plans.push({
      field: field.name,
      label: label(field),
      count: locked ? 0 : ctx.count,
      blocked: locked ? ctx.count + ctx.blocked : ctx.blocked,
      locked,
      examples: ctx.examples,
    })
    if (!locked && ctx.count) changes[field.name] = next
  }
  return { plans, changes }
}

export function checkOptions(options: FindOptions) {
  if (typeof options.find !== 'string' || options.find.trim().length < 2)
    throw new APIError('Enter at least two characters to find.', 400)
  if (
    options.find.length > 200 ||
    typeof options.replace !== 'string' ||
    options.replace.length > 500
  )
    throw new APIError('That is too long to find or replace.', 400)
  if (options.find === options.replace) throw new APIError('The replacement is the same text.', 400)
}

const hasDrafts = (versions: unknown) =>
  Boolean(versions && typeof versions === 'object' && (versions as { drafts?: unknown }).drafts)
const keyOf = (target: Target) =>
  target.global ? `global:${target.global}` : `${target.collection}:${target.id}`

export async function findMatches(
  payload: Payload,
  user: TypedUser,
  options: FindOptions,
  locale?: string,
): Promise<RecordPlan[]> {
  if (!canEdit(user)) throw new APIError('Your role can’t change content.', 403)
  checkOptions(options)
  const localeArg = locale ? { locale: locale as LocaleCode } : {}
  const suffix = locale ? `?locale=${encodeURIComponent(locale)}` : ''
  const fromCollections = await Promise.all(
    replaceCollections.map(async (slug) => {
      const config = payload.collections[slug]?.config
      if (!config) return []
      const result = await payload.find({
        collection: slug,
        user,
        overrideAccess: false,
        depth: 0,
        limit: perCollection,
        pagination: false,
        ...(hasDrafts(config.versions) ? { draft: true } : {}),
        ...localeArg,
      })
      const kind = typeof config.labels?.singular === 'string' ? config.labels.singular : slug
      const titleField = config.admin?.useAsTitle || 'id'
      return result.docs.flatMap((doc): RecordPlan[] => {
        const record = doc as unknown as Record<string, unknown>
        const { plans } = planRecord(config.fields, record, options)
        if (!plans.length) return []
        const target = { collection: slug, id: record.id as number }
        return [
          {
            target,
            key: keyOf(target),
            kind,
            title: String(record[titleField] || `#${record.id}`),
            href: `/admin/collections/${slug}/${record.id}${suffix}`,
            updatedAt: String(record.updatedAt),
            fields: plans,
          },
        ]
      })
    }),
  )
  const fromGlobals = await Promise.all(
    replaceGlobals.map(async (slug): Promise<RecordPlan[]> => {
      const config = payload.globals.config.find((g) => g.slug === slug)
      if (!config) return []
      const doc = (await payload.findGlobal({
        slug,
        user,
        overrideAccess: false,
        depth: 0,
        ...localeArg,
      })) as unknown as Record<string, unknown>
      const { plans } = planRecord(config.fields, doc, options)
      if (!plans.length) return []
      const target = { global: slug }
      return [
        {
          target,
          key: keyOf(target),
          kind: 'Settings',
          title: typeof config.label === 'string' ? config.label : slug,
          href: `/admin/globals/${slug}${suffix}`,
          updatedAt: String(doc.updatedAt),
          fields: plans,
        },
      ]
    }),
  )
  return [...fromCollections.flat(), ...fromGlobals.flat()]
}

export type ApplyResult = {
  changed: { key: string; title: string; count: number }[]
  skipped: { key: string; title: string; reason: string }[]
}

// Applies the replacement to the records chosen from the preview. Each is read again first: one
// saved since the preview is skipped, so nobody's newer work is overwritten.
export async function applyReplace(
  payload: Payload,
  user: TypedUser,
  options: FindOptions,
  chosen: { key: string; updatedAt: string }[],
  locale?: string,
): Promise<ApplyResult> {
  if (!canEdit(user)) throw new APIError('Your role can’t change content.', 403)
  checkOptions(options)
  if (!Array.isArray(chosen) || !chosen.length) throw new APIError('Choose what to change.', 400)
  if (chosen.length > maxRecords)
    throw new APIError(`Change at most ${maxRecords} records at a time.`, 400)
  const localeArg = locale ? { locale: locale as LocaleCode } : {}
  const result: ApplyResult = { changed: [], skipped: [] }
  for (const { key, updatedAt } of chosen) {
    const [kind, rest] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
    const global =
      kind === 'global' ? (replaceGlobals as readonly string[]).find((g) => g === rest) : undefined
    const collection = !global
      ? (replaceCollections as readonly string[]).find((c) => c === kind)
      : undefined
    const id = Number(rest)
    if (!global && (!collection || !Number.isSafeInteger(id))) {
      result.skipped.push({ key, title: key, reason: 'Not something find and replace can change.' })
      continue
    }
    let title = key
    try {
      if (global) {
        const config = payload.globals.config.find((g) => g.slug === global)!
        title = typeof config.label === 'string' ? config.label : global
        const doc = (await payload.findGlobal({
          slug: global as GlobalSlug,
          user,
          overrideAccess: false,
          depth: 0,
          ...localeArg,
        })) as unknown as Record<string, unknown>
        if (String(doc.updatedAt) !== updatedAt) {
          result.skipped.push({
            key,
            title,
            reason: 'Saved by someone since you searched. Search again.',
          })
          continue
        }
        const { plans, changes } = planRecord(config.fields, doc, options)
        if (!Object.keys(changes).length) {
          result.skipped.push({ key, title, reason: 'Nothing left to change.' })
          continue
        }
        await payload.updateGlobal({
          slug: global as GlobalSlug,
          data: changes,
          user,
          overrideAccess: false,
          depth: 0,
          ...localeArg,
        })
        result.changed.push({ key, title, count: plans.reduce((n, p) => n + p.count, 0) })
      } else {
        const config = payload.collections[collection as CollectionSlug].config
        const drafts = hasDrafts(config.versions)
        const doc = (await payload.findByID({
          collection: collection as CollectionSlug,
          id,
          user,
          overrideAccess: false,
          depth: 0,
          ...(drafts ? { draft: true } : {}),
          ...localeArg,
        })) as unknown as Record<string, unknown>
        const titleField = config.admin?.useAsTitle || 'id'
        title = String(doc[titleField] || `#${id}`)
        if (String(doc.updatedAt) !== updatedAt) {
          result.skipped.push({
            key,
            title,
            reason: 'Saved by someone since you searched. Search again.',
          })
          continue
        }
        const { plans, changes } = planRecord(config.fields, doc, options)
        if (!Object.keys(changes).length) {
          result.skipped.push({ key, title, reason: 'Nothing left to change.' })
          continue
        }
        await payload.update({
          collection: collection as CollectionSlug,
          id,
          data: { ...changes, ...(drafts ? { _status: 'draft' } : {}) },
          user,
          overrideAccess: false,
          depth: 0,
          ...(drafts ? { draft: true } : {}),
          ...localeArg,
        })
        result.changed.push({ key, title, count: plans.reduce((n, p) => n + p.count, 0) })
      }
    } catch (error) {
      result.skipped.push({
        key,
        title,
        reason: error instanceof Error ? error.message : 'Could not be saved.',
      })
    }
  }
  if (result.changed.length)
    await audit(payload, {
      action: 'find-replace',
      actor: user as never,
      summary: `Replaced “${options.find.slice(0, 80)}” with “${options.replace.slice(0, 80)}” in ${result.changed.length} record${result.changed.length === 1 ? '' : 's'}`,
      detail: {
        find: options.find,
        replace: options.replace,
        matchCase: Boolean(options.matchCase),
        wholeWord: Boolean(options.wholeWord),
        locale: locale ?? null,
        changed: result.changed,
        skipped: result.skipped,
      },
    })
  return result
}
