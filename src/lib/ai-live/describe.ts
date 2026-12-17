import {
  APIError,
  type CollectionSlug,
  type Field,
  type GlobalSlug,
  type PayloadRequest,
} from 'payload'
import { lockableFields, type Policies } from '../../cms/protection'

// What an AI tool needs to write a collection or global correctly, from the CMS's own config, so
// bespoke collections are described the same way as the built-in ones: a JSON Schema of its
// fields, with Design OS flags on each property.
//   x-ai-writable  whether the AI connection may set it (false for sign-offs, approvals and
//                  anything only people or administrators set);
//   x-lockable     whether a person can approve or lock it;
//   x-protection   for one record (`id`), whether it is default, approved or locked; a locked
//                  field must not be changed;
//   x-localized    translated per language (write a translation with `locale`);
//   x-relation-to  the collection(s) an id points to.

type Schema = Record<string, unknown> & {
  properties?: Record<string, Schema>
  required?: string[]
}
type FieldAccess = (args: Record<string, unknown>) => unknown
// Fields only the system or people set, whatever their access says.
const systemFields = ['id', 'createdAt', 'updatedAt', 'protection', '_status', 'publishedAt']

const labelOf = (label: unknown, fallback: string) => (typeof label === 'string' ? label : fallback)
const text = (value: unknown) => (typeof value === 'string' ? value : undefined)

async function writable(field: Field, req: PayloadRequest, operation: 'create' | 'update') {
  const access = (field as { access?: Record<string, FieldAccess | undefined> }).access?.[operation]
  if (!access) return true
  try {
    return Boolean(await access({ req, data: {}, siblingData: {}, doc: {} }))
  } catch {
    return false
  }
}

async function schemaOf(fields: Field[], req: PayloadRequest): Promise<Schema> {
  const properties: Record<string, Schema> = {}
  const required: string[] = []
  for (const field of fields) {
    // Layout only: their fields belong to the parent.
    if (field.type === 'row' || field.type === 'collapsible') {
      const inner = await schemaOf(field.fields, req)
      Object.assign(properties, inner.properties)
      required.push(...(inner.required || []))
      continue
    }
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const inner = await schemaOf(tab.fields, req)
        if ('name' in tab && tab.name)
          properties[tab.name] = { type: 'object', title: labelOf(tab.label, tab.name), ...inner }
        else {
          Object.assign(properties, inner.properties)
          required.push(...(inner.required || []))
        }
      }
      continue
    }
    if (field.type === 'ui' || field.type === 'join' || !('name' in field) || !field.name) continue
    if ((field as { hidden?: boolean }).hidden) continue
    const schema = await fieldSchema(field, req)
    if (systemFields.includes(field.name)) schema['x-ai-writable'] = false
    properties[field.name] = schema
    if ((field as { required?: boolean }).required) required.push(field.name)
  }
  return { properties, ...(required.length ? { required } : {}) }
}

async function fieldSchema(field: Field & { name: string }, req: PayloadRequest): Promise<Schema> {
  const f = field as Record<string, unknown> & { admin?: Record<string, unknown> }
  const many = f.hasMany === true
  let schema: Schema
  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'code':
      schema = { type: 'string', maxLength: f.maxLength, minLength: f.minLength }
      break
    case 'email':
      schema = { type: 'string', format: 'email' }
      break
    case 'number':
      schema = { type: 'number', minimum: f.min, maximum: f.max }
      break
    case 'checkbox':
      schema = { type: 'boolean' }
      break
    case 'date':
      schema = { type: 'string', format: 'date-time' }
      break
    case 'select':
    case 'radio': {
      const options = ((f.options as unknown[]) || []).map((o) =>
        typeof o === 'string' ? o : (o as { value: string }).value,
      )
      schema = { type: 'string', enum: options }
      break
    }
    case 'point':
      schema = { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }
      break
    case 'relationship':
    case 'upload': {
      const to = f.relationTo as string | string[]
      schema = Array.isArray(to)
        ? {
            type: 'object',
            properties: {
              relationTo: { type: 'string', enum: to },
              value: { type: ['integer', 'string'] },
            },
            required: ['relationTo', 'value'],
          }
        : { type: ['integer', 'string'], description: `The id of a ${to} record.` }
      schema['x-relation-to'] = to
      break
    }
    case 'richText':
      schema = { type: 'object', description: 'Rich text (Lexical JSON).' }
      break
    case 'json':
      schema =
        field.name === 'composition'
          ? {
              type: 'object',
              description:
                'The page composition: { root: { props }, content: [sections] }. See list_sections; check it with validate_composition.',
            }
          : { description: 'Any JSON value.' }
      break
    case 'group':
      schema = { type: 'object', ...(await schemaOf(field.fields, req)) }
      break
    case 'array':
      schema = {
        type: 'array',
        items: { type: 'object', ...(await schemaOf(field.fields, req)) },
        minItems: f.minRows,
        maxItems: f.maxRows,
      }
      break
    case 'blocks':
      schema = {
        type: 'array',
        items: {
          oneOf: await Promise.all(
            ((f.blocks as { slug: string; fields: Field[] }[]) || []).map(async (block) => {
              const inner = await schemaOf(block.fields, req)
              return {
                type: 'object',
                properties: { blockType: { const: block.slug }, ...inner.properties },
                required: ['blockType', ...(inner.required || [])],
              }
            }),
          ),
        },
      }
      break
    default:
      schema = {}
  }
  if (many && field.type !== 'array' && field.type !== 'blocks')
    schema = { type: 'array', items: schema, 'x-relation-to': schema['x-relation-to'] }
  const description = text(f.admin?.description)
  const label = labelOf(f.label, field.name)
  const withDefault = 'defaultValue' in f && typeof f.defaultValue !== 'function'
  return Object.fromEntries(
    Object.entries({
      title: label,
      ...schema,
      ...(description ? { description } : {}),
      ...(withDefault ? { default: f.defaultValue } : {}),
      ...(f.admin?.readOnly ? { readOnly: true } : {}),
      ...(f.localized ? { 'x-localized': true } : {}),
      'x-ai-writable':
        (await writable(field, req, 'create')) && (await writable(field, req, 'update')),
    }).filter(([, value]) => value !== undefined),
  )
}

type Target = { collection?: string; global?: string; id?: number | string; locale?: string }

// The collections and globals the AI connection can read and write.
export function describeTargets(req: PayloadRequest) {
  const reachable = (fields: Field[]) =>
    fields.some((field) => 'name' in field && field.name === 'protection')
  return {
    collections: Object.values(req.payload.collections)
      .map(({ config }) => config)
      .filter((config) => reachable(config.fields))
      .map((config) => ({
        slug: config.slug,
        label: labelOf(config.labels?.plural, config.slug),
        ...(config.upload ? { upload: true } : {}),
      })),
    globals: req.payload.config.globals
      .filter((config) => reachable(config.fields))
      .map((config) => ({ slug: config.slug, label: labelOf(config.label, config.slug) })),
  }
}

export async function describeTarget(req: PayloadRequest, target: Target) {
  const { payload, user } = req
  const config = target.collection
    ? payload.collections[target.collection as CollectionSlug]?.config
    : payload.config.globals.find((item) => item.slug === target.global)
  if (!config) throw new APIError('This target is not available to the AI connection.', 400)
  const body = await schemaOf(config.fields, req)
  const lockable = new Set(lockableFields(config as never).map((field) => field.name))
  let record: Record<string, unknown> | null = null
  if (target.collection && target.id !== undefined)
    record = (await payload
      .findByID({
        collection: target.collection as CollectionSlug,
        id: target.id,
        draft: true,
        depth: 0,
        user,
        overrideAccess: false,
        req,
      } as never)
      .catch(() => null)) as Record<string, unknown> | null
  else if (target.global)
    record = (await payload.findGlobal({
      slug: target.global as GlobalSlug,
      draft: true,
      depth: 0,
      user,
      overrideAccess: false,
      req,
    } as never)) as unknown as Record<string, unknown>
  if (target.collection && target.id !== undefined && !record)
    throw new APIError('That record does not exist.', 404)
  const protection = (record?.protection || {}) as Policies
  for (const [name, schema] of Object.entries(body.properties || {})) {
    if (lockable.has(name)) {
      schema['x-lockable'] = true
      if (record) schema['x-protection'] = protection[name]?.state || 'default'
      if (protection[name]?.state === 'locked') schema['x-ai-writable'] = false
    }
  }
  const access =
    (config as unknown as { access?: Record<string, FieldAccess | undefined> }).access || {}
  const allowed = async (operation: string) => {
    const check = access[operation]
    if (!check) return Boolean(user)
    try {
      return Boolean(await check({ req }))
    } catch {
      return false
    }
  }
  const isCollection = Boolean(target.collection)
  return {
    kind: isCollection ? 'collection' : 'global',
    slug: config.slug,
    label: isCollection
      ? labelOf((config as { labels?: { plural?: unknown } }).labels?.plural, config.slug)
      : labelOf((config as { label?: unknown }).label, config.slug),
    // What the AI connection can do here. It never deletes or publishes.
    ai: {
      read: true,
      ...(isCollection ? { create: await allowed('create') } : {}),
      update: await allowed('update'),
      delete: false,
      publish: false,
    },
    drafts: Boolean((config as { versions?: { drafts?: unknown } }).versions?.drafts),
    ...((config as { upload?: unknown }).upload
      ? { upload: 'Add files with the upload action (JPEG, PNG, WebP or AVIF; never SVG).' }
      : {}),
    ...(record
      ? {
          record: {
            id: record.id,
            updatedAt: record.updatedAt,
            title: record.title ?? record.name,
          },
        }
      : {}),
    schema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      ...body,
    },
  }
}
