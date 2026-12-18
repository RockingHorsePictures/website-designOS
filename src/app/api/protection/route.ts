import { cms, currentUser } from '@/lib/cms'
import { lockableFields, policyApproval, type Policies, type Policy } from '@/cms/protection'
import { createLocalReq, type CollectionSlug, type GlobalSlug, type Payload } from 'payload'
import { advisoryLock } from '@/lib/transaction'
import { lockedUses } from '@/lib/references'
import { audit, recordName } from '@/lib/audit'

type User = NonNullable<Awaited<ReturnType<typeof currentUser>>>
const states = ['default', 'approved', 'locked'] as const
type State = (typeof states)[number]

// Approving and locking: anyone who can publish. Removing a lock: the same people, or only
// administrators when Site Settings → Locks says so.
const canApprove = (user: User) => ['admin', 'editor'].includes(user.role)
async function canUnlock(payload: Payload, user: User) {
  if (user.role === 'admin') return true
  if (!canApprove(user)) return false
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
  return settings.unlocking !== 'admins'
}

async function target(request: Request) {
  const user = await currentUser()
  if (!user) throw new Error('Sign in to view approvals.')
  const payload = await cms()
  const params = new URL(request.url).searchParams
  const collection = params.get('collection') as CollectionSlug | null
  const global = params.get('global') as GlobalSlug | null
  const id = Number(params.get('id'))
  const config = collection
    ? payload.collections[collection]?.config
    : payload.config.globals.find((item) => item.slug === global)
  if (!config?.fields.some((field) => 'name' in field && field.name === 'protection'))
    throw new Error('This target does not support approvals.')
  const doc = collection
    ? await payload.findByID({ collection, id, depth: 0, draft: true, overrideAccess: false, user })
    : await payload.findGlobal({ slug: global!, depth: 0, overrideAccess: false, user })
  const globalLabel = payload.config.globals.find((g) => g.slug === global)?.label
  const where = (latest: Record<string, unknown>) =>
    collection
      ? recordName(payload.collections[collection].config, latest, id)
      : typeof globalLabel === 'string'
        ? globalLabel
        : String(global)
  return {
    payload,
    user,
    collection,
    global,
    id,
    doc: doc as unknown as Record<string, unknown>,
    fields: lockableFields(config as { fields: typeof config.fields; upload?: unknown }),
    where,
  }
}
export async function GET(request: Request) {
  try {
    const { doc, fields, user, payload, collection, id } = await target(request)
    const uses = collection ? await lockedUses(payload, { collection, id }) : []
    return Response.json(
      {
        fields: fields.map((field) => ({ ...field, value: doc[field.name as keyof typeof doc] })),
        policies: doc.protection || {},
        canApprove: canApprove(user),
        canUnlock: await canUnlock(payload, user),
        updatedAt: doc.updatedAt,
        // Locked content elsewhere that shows this record (src/lib/references).
        lockedUses: uses.map((use) => ({
          title: use.title,
          field: use.field,
          href: use.global
            ? `/admin/globals/${use.global}`
            : `/admin/collections/${use.collection}/${use.id}`,
        })),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch {
    return Response.json({ error: 'Sign in and select an existing record.' }, { status: 403 })
  }
}

// Body: { field, state } for one field, { all: state } for every field of the record, or
// { request: field } to ask for a lock to be removed (recorded in the audit log, for whoever can
// unlock it; src/app/(payload)/admin/locked).
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return new Response('Invalid origin', { status: 403 })
  try {
    const { payload, user, collection, global, id, doc, fields, where } = await target(request)
    if (user.role === 'ai')
      return Response.json(
        { error: 'Ask a person to approve this change in the admin.' },
        { status: 403 },
      )
    const body = await request.json()
    const label = (name: string) => fields.find((field) => field.name === name)?.label || name
    const targetRef = collection ? { collection, id } : { collection: `global:${global}` }
    if (typeof body.request === 'string') {
      if (!fields.some((field) => field.name === body.request))
        return new Response('Invalid field', { status: 400 })
      const policy = ((doc.protection as Policies) || {})[body.request]
      if (policy?.state !== 'locked')
        return Response.json({ error: 'That field is not locked.' }, { status: 409 })
      await audit(payload, {
        action: 'unlock-requested',
        summary: `Asked to unlock “${label(body.request)}” on ${where(doc)}`,
        actor: user,
        headers: request.headers,
        target: targetRef,
        detail: { field: body.request, lockedBy: policy.by },
      })
      return Response.json({ ok: true })
    }
    if (!canApprove(user))
      return Response.json(
        { error: 'Only editors and administrators can approve or lock.' },
        { status: 403 },
      )
    const state = (body.all ?? body.state) as State
    const names: string[] =
      body.all !== undefined ? fields.map((field) => field.name) : [body.field]
    if (
      !states.includes(state) ||
      !names.length ||
      !names.every((name) => fields.some((field) => field.name === name))
    )
      return new Response('Invalid approval', { status: 400 })
    const unlocking = await canUnlock(payload, user)
    const req = await createLocalReq({ user, context: { policyApproval } }, payload)
    req.transactionID = (await payload.db.beginTransaction()) || undefined
    if (!req.transactionID) throw new Error('Approval requires a transaction.')
    try {
      await advisoryLock(req, 742193802)
      const latest = (collection
        ? await payload.findByID({ collection, id, depth: 0, draft: true, req })
        : await payload.findGlobal({ slug: global!, depth: 0, req })) as unknown as Record<
        string,
        unknown
      >
      if (body.updatedAt !== latest.updatedAt)
        throw Object.assign(new Error('This record changed. Reload it before approving.'), {
          status: 409,
        })
      const current = (latest.protection as Policies) || {}
      const changed = names.filter((name) => (current[name]?.state || 'default') !== state)
      const unlocked = changed.filter((name) => current[name]?.state === 'locked')
      if (unlocked.length && !unlocking)
        throw Object.assign(
          new Error(
            `Only administrators can unlock on this site (Site Settings → Locks). Ask an administrator to unlock ${unlocked.map((name) => `“${label(name)}”`).join(', ')}.`,
          ),
          { status: 403 },
        )
      if (changed.length) {
        const stamp: Policy = { state, by: user.email, at: new Date().toISOString() }
        const protection = {
          ...current,
          ...Object.fromEntries(changed.map((name) => [name, stamp])),
        }
        if (collection)
          await payload.update({
            collection,
            id,
            data: { protection },
            draft: '_status' in doc,
            req,
          })
        else await payload.updateGlobal({ slug: global as 'theme', data: { protection }, req })
        for (const name of changed) {
          const before = current[name]?.state || 'default'
          await audit(
            payload,
            {
              action: state === 'default' ? 'unlocked' : state,
              summary:
                state === 'approved'
                  ? `Approved “${label(name)}” on ${where(latest)}`
                  : state === 'locked'
                    ? `Locked “${label(name)}” on ${where(latest)}`
                    : `Removed the ${before === 'locked' ? 'lock' : 'approval'} from “${label(name)}” on ${where(latest)}`,
              target: targetRef,
              detail: { field: name, from: before, to: state },
            },
            req,
          )
        }
      }
      await payload.db.commitTransaction(await req.transactionID)
      return Response.json({ ok: true, changed: changed.length })
    } catch (error) {
      await payload.db.rollbackTransaction(await req.transactionID)
      throw error
    }
  } catch (error) {
    const status =
      typeof error === 'object' && error && 'status' in error ? Number(error.status) : 500
    if (status >= 500) console.error(error)
    return Response.json(
      {
        error:
          status < 500 && error instanceof Error
            ? error.message
            : 'The approval could not be saved. Reload and try again.',
      },
      { status: status < 500 ? status : 409 },
    )
  }
}
