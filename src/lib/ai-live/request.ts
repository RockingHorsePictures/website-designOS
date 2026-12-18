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
  action: 'read' | 'create' | 'update' | 'upload'
  collection?: string
  global?: string
  id?: number | string
  where?: Record<string, unknown>
  page?: number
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

export async function runAIRequest(
  payload: Payload,
  user: TypedUser,
  input: AIRequest,
  mode: Mode,
): Promise<unknown> {
  if (!['read', 'create', 'update', 'upload'].includes(input.action))
    throw new APIError('Supported actions: read, create, update, upload.', 400)
  if (mode.readOnly && input.action !== 'read')
    throw new APIError(
      mode.live
        ? 'AI edits are switched off on this site. Ask the owner to allow them (Overview → AI editing), or send them the change to make.'
        : 'Production AI access is read-only. Use preview for changes.',
      403,
    )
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
  if (input.requestId !== undefined && !/^[A-Za-z0-9_-]{8,100}$/.test(String(input.requestId)))
    throw new APIError('requestId must be 8–100 letters, digits, - or _.', 400)
  const requestId = input.action === 'read' ? undefined : input.requestId
  if (input.batchId !== undefined && !/^[A-Za-z0-9_-]{1,100}$/.test(String(input.batchId)))
    throw new APIError('batchId must be 1–100 letters, digits, - or _.', 400)
  const batchName = typeof input.batchName === 'string' ? input.batchName.trim() : ''
  if (batchName.length > 120) throw new APIError('Keep batchName under 120 characters.', 400)
  if (batchName && !input.batchId) throw new APIError('batchName needs a batchId.', 400)
  const rationale = typeof input.rationale === 'string' ? input.rationale.trim() : ''
  if (mode.live && input.action !== 'read' && rationale.length < 3)
    throw new APIError(
      'Live-site writes need a rationale: one sentence saying why, for the owner reviewing Changes by AI.',
      400,
    )
  if (rationale.length > 500) throw new APIError('Keep the rationale under 500 characters.', 400)
  // A write without a batch is a batch of its own.
  const logged = {
    requestId,
    rationale: rationale || undefined,
    batchId: input.batchId || `single-${randomUUID()}`,
    batchName: batchName || undefined,
  }
  return bridged(payload, user, input.action !== 'read', async (req) => {
    const options: Record<string, unknown> = {
      req,
      user,
      overrideAccess: false,
      depth: 0,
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
        return payload.findGlobal({ slug, ...options, draft: true } as never)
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
          title: String(target && 'label' in target && target.label ? target.label : slug),
          locale: input.locale,
          fields,
          before: pick(before, fields),
          after: written(after, fields),
        })
      return after
    }

    const collection = input.collection as CollectionSlug
    if (input.action === 'read')
      return input.id
        ? payload.findByID({ collection, id: input.id, draft: true, ...options } as never)
        : payload.find({
            collection,
            draft: true,
            where: input.where as never,
            page: input.page || 1,
            limit: 100,
            ...options,
          } as never)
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
  })
}
