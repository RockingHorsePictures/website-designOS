import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import {
  APIError,
  createLocalReq,
  type CollectionSlug,
  type GlobalSlug,
  type Payload,
  type PayloadRequest,
  type TypedUser,
} from 'payload'
import { randomUUID } from 'node:crypto'
import { aiBridge } from '../../cms/ai-bridge'
import { blockCompositionSchema, compositionSchema } from '../../editor/registry/schema'
import { prepareForSave } from '../../editor/registry/versions'
import { checkUpload } from './upload'
import { describeTarget, describeTargets } from './describe'
import { defaultLocale, isLocale } from '../locales'
import { advisoryLock } from '../transaction'

// One read or write by an AI account, through Payload's normal access rules and lock hooks. Used
// by the local bridge (scripts/ai-client.ts) and the live-site API (/api/ai/request).
//
// On the live site every write must say when the AI last read the record (`expectedUpdatedAt`):
// if a person saved it since, the write is refused, so nobody's edit is silently overwritten. Each
// live write is recorded with what it replaced, for Overview → Changes by AI → Undo.
//
// Each write is one database transaction under the content lock, so the freshness check, the
// write and its log entry cannot be split by a person's save. A write may carry a `requestId`
// (the clients send one): repeating a request that already succeeded returns the record as it
// is now instead of creating or applying it twice, so retries after a timeout are safe.

export type AIRequest = {
  action: 'read' | 'describe' | 'create' | 'update' | 'upload' | 'batch'
  collection?: string
  global?: string
  id?: number | string
  where?: Record<string, unknown>
  page?: number
  // Reads: how many (1–100), which fields, in what order, and how deep to fill in related records.
  limit?: number
  select?: string[] | Record<string, unknown>
  sort?: string | string[]
  depth?: number
  // Batch: up to 25 creates and updates, written together or not at all.
  operations?: AIOperation[]
  data?: Record<string, unknown>
  locale?: string
  expectedUpdatedAt?: string
  file?: string
  requestId?: string
  // Live writes: why this change is being made, in a sentence the owner will read, and the batch
  // (one task's writes share it) so a person can review and undo the task together.
  rationale?: string
  batchId?: string
  // A name for the batch, shown in Changes by AI (e.g. "Audit fixes, 17 Dec").
  batchName?: string
}
export type AIOperation = Pick<
  AIRequest,
  'collection' | 'global' | 'id' | 'data' | 'locale' | 'expectedUpdatedAt' | 'rationale'
> & { action: 'create' | 'update' }
type Logged = { requestId?: string; rationale?: string; batchId?: string; batchName?: string }
type Mode = {
  readOnly: boolean
  live?: boolean
  upload?: { data: Buffer; name: string; mimetype: string; size: number }
}
const adapter = (payload: Payload) => payload.db as unknown as PostgresAdapter
// The connection of the request's transaction, so log entries commit or roll back with the write.
async function dbOf(req: PayloadRequest) {
  const tx = await req.transactionID
  return tx ? adapter(req.payload).sessions[tx].db : adapter(req.payload).drizzle
}
// Same key as publishing and every content save (src/cms/protection.ts).
const contentLock = 742193802
const titleOf = (doc: Record<string, unknown> | null | undefined) =>
  String(doc?.title || doc?.name || doc?.filename || doc?.slug || doc?.from || doc?.id || '')
const pick = (doc: Record<string, unknown> | null | undefined, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, doc?.[k] ?? null]))
// The fields written, and when the record was saved: undo compares it to tell later edits apart.
const written = (doc: Record<string, unknown>, keys: string[]) => ({
  ...pick(doc, keys),
  updatedAt: doc.updatedAt ?? null,
})

async function record(
  req: PayloadRequest,
  user: TypedUser,
  request: { requestId?: string; rationale?: string; batchId?: string; batchName?: string },
  change: {
    action: string
    collection?: string
    global?: string
    id?: unknown
    title: string
    locale?: string
    fields: string[]
    before?: unknown
    after?: unknown
  },
) {
  await (
    await dbOf(req)
  ).execute(sql`INSERT INTO designos_ai_changes
    (actor, action, collection, global, doc_id, title, locale, fields, before, after, request_id,
      rationale, batch_id)
    VALUES (${user.email}, ${change.action}, ${change.collection ?? null}, ${change.global ?? null},
      ${change.id === undefined ? null : String(change.id)}, ${change.title.slice(0, 200)},
      ${change.locale ?? null}, ${JSON.stringify(change.fields)}::jsonb,
      ${change.before === undefined ? null : JSON.stringify(change.before)}::jsonb,
      ${change.after === undefined ? null : JSON.stringify(change.after)}::jsonb,
      ${request.requestId ?? null}, ${request.rationale ?? null}, ${request.batchId ?? null})`)
  // The batch's name, with the write (the first name given is kept).
  if (request.batchName && request.batchId)
    await (
      await dbOf(req)
    ).execute(sql`INSERT INTO designos_ai_batches (id, name)
      VALUES (${request.batchId}, ${request.batchName}) ON CONFLICT (id) DO NOTHING`)
}

// A write this connection already made with the same requestId, if any.
async function earlier(req: PayloadRequest, user: TypedUser, requestId: string | undefined) {
  if (!requestId) return null
  const { rows } = await (
    await dbOf(req)
  ).execute(sql`SELECT collection, global, doc_id FROM designos_ai_changes
    WHERE actor = ${user.email} AND request_id = ${requestId} LIMIT 1`)
  return (
    (rows[0] as { collection: string | null; global: string | null; doc_id: string | null }) || null
  )
}

// Runs one bridge call in its own transaction (committed only if everything succeeds), marked as
// coming through the bridge so content hooks accept it from an AI account.
async function bridged<T>(
  payload: Payload,
  user: TypedUser,
  write: boolean,
  run: (req: PayloadRequest) => Promise<T>,
): Promise<T> {
  const req = await createLocalReq({ user, context: { aiBridge } }, payload)
  const tx = write ? await payload.db.beginTransaction() : null
  if (!tx) return run(req)
  req.transactionID = tx
  try {
    await advisoryLock(req, contentLock)
    const result = await run(req)
    await payload.db.commitTransaction(tx)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(tx)
    throw error
  }
}

function fresh(current: { updatedAt?: unknown } | null, expected: string | undefined) {
  if (!expected)
    throw new APIError(
      'Live-site updates need expectedUpdatedAt: read the record first and send its updatedAt.',
      400,
    )
  const actual = current?.updatedAt ? new Date(String(current.updatedAt)).getTime() : NaN
  if (actual !== new Date(expected).getTime())
    throw new APIError(
      `This changed since you read it (now saved at ${String(current?.updatedAt)}). Read it again, then reapply only your change.`,
      409,
    )
}

// Page and reusable-block compositions are checked before the write, so an AI tool gets every
// problem with its path into the composition (`composition.content.2.props.heading`). The CMS's
// own check, for editors, names only the first problem, in words.
function checkComposition(
  collection: string | undefined,
  data: Record<string, unknown> | undefined,
) {
  const schema =
    collection === 'pages'
      ? compositionSchema
      : collection === 'blocks'
        ? blockCompositionSchema
        : null
  if (!schema || !data || !('composition' in data)) return
  const parsed = schema.safeParse(prepareForSave(data.composition))
  if (parsed.success) return
  throw new APIError('The composition is invalid.', 400, {
    errors: parsed.error.issues.map((issue) => ({
      path: ['composition', ...issue.path.map(String)].join('.'),
      message: issue.message,
    })),
  })
}

// Reads: the options, checked, as Payload takes them.
const fieldName = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/
// Names that would reach an object's prototype when used as keys.
const reserved = new Set(['__proto__', 'constructor', 'prototype'])
const isFieldName = (name: unknown): name is string =>
  typeof name === 'string' &&
  fieldName.test(name) &&
  !name.split('.').some((part) => reserved.has(part))
// Payload's own select shape: { field: true, group: { field: true } }, with plain field names.
function validSelect(value: object, level: number): boolean {
  const entries = Object.entries(value)
  return (
    level < 6 &&
    entries.length > 0 &&
    entries.length <= 100 &&
    entries.every(
      ([key, inner]) =>
        isFieldName(key) &&
        !key.includes('.') &&
        (inner === true ||
          (Boolean(inner) &&
            typeof inner === 'object' &&
            !Array.isArray(inner) &&
            validSelect(inner, level + 1))),
    )
  )
}
function readOptions(input: AIRequest) {
  const limit = input.limit ?? 100
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new APIError('limit must be a whole number from 1 to 100.', 400)
  const depth = input.depth ?? 0
  if (!Number.isInteger(depth) || depth < 0 || depth > 3)
    throw new APIError('depth must be 0, 1, 2 or 3.', 400)
  const sorts = input.sort === undefined ? [] : [input.sort].flat()
  if (
    sorts.length > 5 ||
    sorts.some((s) => typeof s !== 'string' || !isFieldName(s.replace(/^-/, '')))
  )
    throw new APIError('sort takes up to 5 field names, each with - in front for descending.', 400)
  let select: Record<string, unknown> | undefined
  if (input.select !== undefined) {
    const names = Array.isArray(input.select) ? input.select : null
    if (names) {
      if (!names.length || names.length > 100 || names.some((n) => !isFieldName(n)))
        throw new APIError('select takes 1–100 field names, e.g. ["title", "seo.title"].', 400)
      // Built as a tree of Maps, so no field name can reach an object's prototype.
      type Tree = Map<string, Tree | true>
      const tree: Tree = new Map()
      for (const name of names as string[]) {
        const parts = name.split('.')
        let at = tree
        parts.forEach((part, index) => {
          if (index === parts.length - 1) return void at.set(part, true)
          const inner = at.get(part)
          const next: Tree = inner instanceof Map ? inner : new Map()
          at.set(part, next)
          at = next
        })
      }
      const plain = (t: Tree): Record<string, unknown> =>
        Object.fromEntries([...t].map(([key, value]) => [key, value === true || plain(value)]))
      select = plain(tree)
    } else if (input.select && typeof input.select === 'object' && validSelect(input.select, 0))
      select = input.select as Record<string, unknown>
    else throw new APIError('select takes a list of field names, e.g. ["title", "seo.title"].', 400)
    // Writes need updatedAt (expectedUpdatedAt), so it always comes back.
    select = { ...select, updatedAt: true }
  }
  return {
    limit,
    depth,
    ...(sorts.length ? { sort: sorts.length === 1 ? sorts[0] : sorts } : {}),
    ...(select ? { select } : {}),
  }
}

// One collection or global the AI connection can reach.
function checkTarget(payload: Payload, input: Pick<AIRequest, 'collection' | 'global' | 'locale'>) {
  if (Boolean(input.collection) === Boolean(input.global))
    throw new APIError('Choose one collection or global.', 400)
  const target = input.collection
    ? payload.collections[input.collection as CollectionSlug]?.config
    : payload.config.globals.find((item) => item.slug === input.global)
  const folders = input.collection === 'payload-folders'
  if (!folders && !target?.fields.some((field) => 'name' in field && field.name === 'protection'))
    throw new APIError('This target is not available to the AI connection.', 400)
  if (input.locale !== undefined && !isLocale(input.locale))
    throw new APIError('Supported actions accept locale as a two-letter language code.', 400)
}

// A batch error says which operation failed.
const operationError = (error: unknown, at: string) =>
  error instanceof APIError
    ? new APIError(`${at}: ${error.message}`, error.status, error.data)
    : error

const actions = ['read', 'describe', 'create', 'update', 'upload', 'batch']

export async function runAIRequest(
  payload: Payload,
  user: TypedUser,
  input: AIRequest,
  mode: Mode,
): Promise<unknown> {
  if (!actions.includes(input.action))
    throw new APIError('Supported actions: read, describe, create, update, upload, batch.', 400)
  const reading = input.action === 'read' || input.action === 'describe'
  if (mode.readOnly && !reading)
    throw new APIError(
      mode.live
        ? 'AI edits are switched off on this site. Ask the owner to allow them (Overview → AI editing), or send them the change to make.'
        : 'Production AI access is read-only. Use preview for changes.',
      403,
    )
  // Describe with no target lists what can be described.
  if (input.action === 'describe' && !input.collection && !input.global)
    return bridged(payload, user, false, async (req) => describeTargets(req))
  if (input.action !== 'batch') checkTarget(payload, input)
  const read = input.action === 'read' ? readOptions(input) : undefined
  if (input.requestId !== undefined && !/^[A-Za-z0-9_-]{8,100}$/.test(String(input.requestId)))
    throw new APIError('requestId must be 8–100 letters, digits, - or _.', 400)
  const requestId = reading ? undefined : input.requestId
  if (input.batchId !== undefined && !/^[A-Za-z0-9_-]{1,100}$/.test(String(input.batchId)))
    throw new APIError('batchId must be 1–100 letters, digits, - or _.', 400)
  const batchName = typeof input.batchName === 'string' ? input.batchName.trim() : ''
  if (batchName.length > 120) throw new APIError('Keep batchName under 120 characters.', 400)
  if (batchName && !input.batchId) throw new APIError('batchName needs a batchId.', 400)
  const rationale = typeof input.rationale === 'string' ? input.rationale.trim() : ''
  if (mode.live && !reading && input.action !== 'batch' && rationale.length < 3)
    throw new APIError(
      'Live-site writes need a rationale: one sentence saying why, for the owner reviewing Changes by AI.',
      400,
    )
  if (rationale.length > 500) throw new APIError('Keep the rationale under 500 characters.', 400)
  // A write without a batch is a batch of its own.
  const logged: Logged = {
    requestId,
    rationale: rationale || undefined,
    batchId: input.batchId || `single-${randomUUID()}`,
    batchName: batchName || undefined,
  }
  if (input.action === 'describe')
    return bridged(payload, user, false, async (req) =>
      describeTarget(req, { ...input, locale: undefined }),
    )
  if (input.action === 'batch') return runBatch(payload, user, input, mode, logged)
  return bridged(payload, user, !reading, (req) =>
    perform(payload, req, user, input, mode, logged, read),
  )
}

// Up to 25 creates and updates in one transaction under the content lock: every one is checked
// (freshness, locks, field rules) and logged as for a single write, and if any fails, none is
// saved. Each is its own change in Changes by AI, in the batch.
async function runBatch(
  payload: Payload,
  user: TypedUser,
  input: AIRequest,
  mode: Mode,
  logged: Logged,
) {
  const operations = input.operations
  if (!Array.isArray(operations) || operations.length < 1 || operations.length > 25)
    throw new APIError('A batch holds 1 to 25 operations, in "operations".', 400)
  if (logged.requestId && logged.requestId.length > 96)
    throw new APIError('A batch requestId has at most 96 characters.', 400)
  const checked = operations.map((operation, i) => {
    const at = `Operation ${i + 1}`
    if (
      !operation ||
      typeof operation !== 'object' ||
      !['create', 'update'].includes(operation.action)
    )
      throw new APIError(`${at}: a batch holds create and update operations.`, 400)
    try {
      checkTarget(payload, operation)
    } catch (error) {
      throw operationError(error, at)
    }
    const why = typeof operation.rationale === 'string' ? operation.rationale.trim() : ''
    if (why.length > 500) throw new APIError(`${at}: keep the rationale under 500 characters.`, 400)
    if (mode.live && (why || logged.rationale || '').length < 3)
      throw new APIError(
        `${at}: live-site writes need a rationale. Give the batch one, or each operation its own.`,
        400,
      )
    return { ...operation, rationale: why || undefined }
  })
  return bridged(payload, user, true, async (req) => {
    const results = []
    for (const [i, operation] of checked.entries()) {
      try {
        results.push(
          await perform(payload, req, user, operation, mode, {
            ...logged,
            requestId: logged.requestId ? `${logged.requestId}-${i + 1}` : undefined,
            rationale: operation.rationale || logged.rationale,
          }),
        )
      } catch (error) {
        throw operationError(error, `Operation ${i + 1}`)
      }
    }
    return { results }
  })
}

// One read or write, inside the caller's transaction.
async function perform(
  payload: Payload,
  req: PayloadRequest,
  user: TypedUser,
  input: AIRequest | AIOperation,
  mode: Mode,
  logged: Logged,
  read?: ReturnType<typeof readOptions>,
): Promise<unknown> {
  const requestId = logged.requestId
  const options: Record<string, unknown> = {
    req,
    user,
    overrideAccess: false,
    depth: read?.depth ?? 0,
    ...(input.locale ? { locale: input.locale, fallbackLocale: defaultLocale } : {}),
  }
  const fields = Object.keys(input.data || {})
  // A repeated request (same requestId) that already succeeded: return the record as it is now.
  const done = await earlier(req, user, requestId)
  if (done)
    return done.global
      ? payload.findGlobal({ slug: done.global as GlobalSlug, ...options, draft: true } as never)
      : payload.findByID({
          collection: done.collection as CollectionSlug,
          id: done.doc_id!,
          ...options,
          draft: true,
        } as never)

  if (input.action === 'upload') {
    if (input.collection !== 'media')
      throw new APIError('Supported actions: uploads go to the media collection only.', 400)
    if (!String(input.data?.alt || '').trim() && input.data?.decorative !== true)
      throw new APIError('Describe the image in data.alt, or set data.decorative to true.', 400)
    // The caller supplies the file (the live API from the request, the local bridge from disk),
    // so this module never touches the file system (which would make bundles trace the site).
    if (!mode.upload)
      throw new APIError(
        'Provide a JSON request file whose "file" is an image inside this website folder.',
        400,
      )
    checkUpload(mode.upload)
    const created = (await payload.create({
      collection: 'media',
      data: input.data as never,
      file: mode.upload,
      ...options,
    } as never)) as unknown as Record<string, unknown>
    if (mode.live)
      await record(req, user, logged, {
        action: 'upload',
        collection: 'media',
        id: created.id,
        title: titleOf(created),
        fields,
        after: written(created, fields),
      })
    return created
  }

  if (input.global) {
    const slug = input.global as GlobalSlug
    if (input.action === 'create') throw new APIError('Globals already exist. Use update.', 400)
    if (input.action === 'read')
      return payload.findGlobal({ slug, ...options, select: read?.select, draft: true } as never)
    const before = (await payload.findGlobal({
      slug,
      ...options,
      draft: true,
      overrideAccess: true,
    } as never)) as unknown as Record<string, unknown>
    if (mode.live) fresh(before, input.expectedUpdatedAt)
    const after = (await payload.updateGlobal({
      slug,
      data: input.data as never,
      ...options,
    } as never)) as unknown as Record<string, unknown>
    if (mode.live)
      await record(req, user, logged, {
        action: 'update',
        global: slug,
        title: String(payload.config.globals.find((item) => item.slug === slug)?.label || slug),
        locale: input.locale,
        fields,
        before: pick(before, fields),
        after: written(after, fields),
      })
    return after
  }

  const collection = input.collection as CollectionSlug
  if (input.action === 'read') {
    // Many records: totalDocs, page and hasNextPage come back with them.
    const query = input as AIRequest
    return query.id
      ? payload.findByID({
          collection,
          id: query.id,
          draft: true,
          ...options,
          select: read?.select,
        } as never)
      : payload.find({
          collection,
          draft: true,
          where: query.where as never,
          page: query.page || 1,
          limit: read?.limit ?? 100,
          ...(read?.sort ? { sort: read.sort } : {}),
          ...options,
          select: read?.select,
        } as never)
  }
  // Writes are drafts (AI_SITE_CONTRACT.md): the record's saved and published states are a
  // person's to set, by saving it themselves and through Save to Preview and Publish to Live.
  const states = ['_status', 'publishedAt'].filter((key) => key in (input.data ?? {}))
  if (states.length)
    throw new APIError(
      `The AI connection saves drafts; a person saves and publishes them. Leave out ${states.join(' and ')}.`,
      400,
    )
  checkComposition(collection, input.data)
  if (input.action === 'create') {
    const created = (await payload.create({
      collection,
      data: input.data as never,
      draft: true,
      ...options,
    } as never)) as unknown as Record<string, unknown>
    if (mode.live)
      await record(req, user, logged, {
        action: 'create',
        collection,
        id: created.id,
        title: titleOf(created),
        locale: input.locale,
        fields,
        after: written(created, fields),
      })
    return created
  }
  if (!input.id) throw new APIError('An individual record ID is required for updates.', 400)
  const before = (await payload
    .findByID({
      collection,
      id: input.id,
      draft: true,
      ...options,
      overrideAccess: true,
    } as never)
    .catch(() => null)) as unknown as Record<string, unknown> | null
  if (!before) throw new APIError('That record does not exist.', 404)
  if (mode.live) fresh(before, input.expectedUpdatedAt)
  const after = (await payload.update({
    collection,
    id: input.id,
    data: input.data as never,
    draft: true,
    ...options,
  } as never)) as unknown as Record<string, unknown>
  if (mode.live)
    await record(req, user, logged, {
      action: 'update',
      collection,
      id: input.id,
      title: titleOf(after),
      locale: input.locale,
      fields,
      before: pick(before, fields),
      after: written(after, fields),
    })
  return after
}
