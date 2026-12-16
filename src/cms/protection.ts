import {
  APIError,
  type CollectionConfig,
  type GlobalConfig,
  type Field,
  type PayloadRequest,
} from 'payload'
import { advisoryLock } from '../lib/transaction'
import {
  compositionSections,
  sectionLabel,
  sectionLockedMessage,
  sectionPrefix,
} from './section-locks'
export {
  compositionSections,
  sectionKey,
  sectionLabel,
  sectionLockedMessage,
  sectionPrefix,
} from './section-locks'
import { prepareForSave } from '../editor/registry/versions'
import { protectBrandAsset } from '../lib/releases'
import { fileInAnyRelease } from '../lib/release-assets'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isAI, readOnlyAI, signOffField } from './access'
import { canEdit, canPublish, canSignOff, isReviewer, needsApproval } from '../lib/roles'
import { requireAIBridge } from './ai-bridge'
import { resetApprovalsOnAIEdit } from './approvals'
import { describeUses, inlineCollections, lockedUses } from '../lib/references'
import { codePreview, codePreviewMessage } from '../lib/code-preview'

const shownInline = (slug: string) => (inlineCollections as readonly string[]).includes(slug)

function requireWritable(req: PayloadRequest) {
  if (codePreview()) throw new APIError(codePreviewMessage(), 403)
  requireAIBridge(req)
  if (readOnlyAI(req.user))
    throw new APIError(
      'This AI connection is read-only. Make changes in the code-preview workspace.',
      403,
    )
}

// A new upload never takes the name of a file a release still shows (its record may have been
// deleted, and Blob storage would overwrite the file) or one another record uses.
async function avoidReleasedName(req: PayloadRequest, collection: 'media' | 'fonts') {
  const file = req.file!
  const dot = file.name.lastIndexOf('.')
  const [base, ext] = dot > 0 ? [file.name.slice(0, dot), file.name.slice(dot)] : [file.name, '']
  let name = file.name
  for (let n = 1; ; n++) {
    const taken =
      (await fileInAnyRelease(req.payload, collection, name)) ||
      (await req.payload.count({ collection, where: { filename: { equals: name } }, req }))
        .totalDocs > 0
    if (!taken) break
    name = `${base}-${n}${ext}`
  }
  file.name = name
}

// Replacing or deleting a file that a release uses: Blob storage keeps it (the adapter never deletes
// a released file). Local storage (development) deletes the files during the operation, so they are
// read here and written back afterwards.
async function keepReleasedFiles(req: PayloadRequest, collection: 'media' | 'fonts', id: unknown) {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return
  const doc = (await req.payload.findByID({
    collection,
    id: id as number,
    depth: 0,
    overrideAccess: true,
    req,
  })) as { filename?: string; sizes?: Record<string, { filename?: string | null }> }
  const upload = req.payload.collections[collection].config.upload
  const dir = typeof upload === 'object' && upload.staticDir ? upload.staticDir : collection
  const names = [doc.filename, ...Object.values(doc.sizes || {}).map((s) => s?.filename)].filter(
    (n): n is string => Boolean(n),
  )
  const kept: KeptFile[] = []
  for (const name of names) {
    const file = path.join(dir, name)
    if (existsSync(file) && (await fileInAnyRelease(req.payload, collection, name)))
      kept.push({ file, data: await readFile(file) })
  }
  if (kept.length) {
    // Kept per record: a bulk delete or update runs its records concurrently on the same request,
    // and one record's afterDelete must not restore (and forget) another record's files before
    // Payload has removed them.
    const all = (req.context.keptFiles as Record<string, KeptFile[]> | undefined) || {}
    const key = keptKey(collection, id)
    req.context.keptFiles = { ...all, [key]: [...(all[key] || []), ...kept] }
  }
}
type KeptFile = { file: string; data: Buffer }
const keptKey = (collection: string, id: unknown) => `${collection}:${String(id)}`
const restoreKeptFiles = async ({
  doc,
  req,
  collection,
}: {
  doc: unknown
  req: PayloadRequest
  collection: { slug: string }
}) => {
  const all = req.context.keptFiles as Record<string, KeptFile[]> | undefined
  const key = keptKey(collection.slug, (doc as { id?: unknown } | undefined)?.id)
  const kept = all?.[key]
  if (kept) {
    for (const { file, data } of kept)
      if (!existsSync(file)) {
        await mkdir(path.dirname(file), { recursive: true })
        await writeFile(file, data)
      }
    delete all[key]
  }
  return doc
}

// Symbol.for, so every copy of this module the bundler makes agrees on it (see ai-bridge.ts).
export const policyApproval = Symbol.for('designos.policy-approval')
export type Policy = { state: 'default' | 'approved' | 'locked'; by?: string; at?: string }
export type Policies = Record<string, Policy>
// A field's label as the admin shows it when the config names none, as Payload makes it
// ("seoTitle" → "Seo Title").
const words = (name: string) =>
  name
    .split(/[\s-]/)
    .filter(Boolean)
    .map((part) => part.split(/(?=[A-Z])/).join(' '))
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
export function editableFields(
  fields: Field[],
): { name: string; label: string; defaultValue?: unknown }[] {
  return fields.flatMap((field) => {
    if (field.type === 'ui') return []
    if (
      'name' in field &&
      field.name &&
      ![
        'protection',
        'publishedAt',
        '_status',
        'updatedAt',
        'createdAt',
        'position',
        '_order',
        // Who may unlock is a site setting, not content to approve.
        'unlocking',
      ].includes(field.name)
    )
      return [
        {
          name: field.name,
          label: typeof field.label === 'string' ? field.label : words(field.name),
          defaultValue: 'defaultValue' in field ? field.defaultValue : undefined,
        },
      ]
    if ('fields' in field) return editableFields(field.fields)
    if (field.type === 'tabs') return field.tabs.flatMap((tab) => editableFields(tab.fields))
    return []
  })
}
// Fields Payload adds to an upload collection describe the file itself (its name, size, image
// sizes); replacing the file changes them, so they are never offered for approval or locking.
export const uploadSystemFields = [
  'filename',
  'mimeType',
  'filesize',
  'width',
  'height',
  'focalX',
  'focalY',
  'sizes',
  'url',
  'thumbnailURL',
  'prefix',
]
export function lockableFields(config: { fields: Field[]; upload?: unknown }) {
  const fields = editableFields(config.fields)
  return config.upload ? fields.filter((field) => !uploadSystemFields.includes(field.name)) : fields
}
const lockedIn = (doc: unknown, name: string) =>
  (doc as { protection?: Policies } | undefined)?.protection?.[name]?.state === 'locked'
const quoted = (label: string) => `“${label}”`
// The refusal for a change to a locked field: which field, who locked it, and how to go on.
export function lockedMessage(label: string, policy?: Policy) {
  return `${quoted(label)} is locked${policy?.by ? ` by ${policy.by}` : ''}. Ask ${policy?.by ? 'them or ' : ''}an administrator to unlock it in Approvals & locks before changing it.`
}
// Every lockable field shows its approval or lock beside its label (src/editor/LockBadge.tsx), and
// a locked field is read-only in the admin form. Payload asks field access for the form's
// permissions without `siblingData`; a save passes it. A save therefore still reaches
// checkProtection, which refuses a change to a locked field by name (423) rather than Payload
// quietly dropping it.
export function lockAware(fields: Field[]): Field[] {
  return fields.map((field): Field => {
    if (field.type === 'ui') return field
    if ('name' in field && field.name) {
      if (formCannotEdit.includes(field.name as never) || field.name === 'unlocking') return field
      const name = field.name
      const own = field.access?.update
      const hidden = Boolean(field.admin?.hidden)
      return {
        ...field,
        access: {
          ...field.access,
          update: (args) =>
            // Reviewers read everything but change only sign-offs (src/lib/roles.ts).
            (isReviewer(args.req?.user) && own !== signOffField) ||
            (args.siblingData === undefined && lockedIn(args.doc, name))
              ? false
              : own
                ? own(args)
                : true,
        },
        ...(!hidden &&
          !field.admin?.components?.Field && {
            admin: {
              ...field.admin,
              components: {
                ...field.admin?.components,
                Label: field.admin?.components?.Label ?? '/src/editor/LockBadge#LockLabel',
              },
            },
          }),
      } as Field
    }
    if (field.type === 'tabs')
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({ ...tab, fields: lockAware(tab.fields) })),
      }
    if ('fields' in field) return { ...field, fields: lockAware(field.fields) } as Field
    return field
  })
}
// Refuses a composition that changes or removes a locked section. Both sides are brought up to
// date first, so a section saved by an older version of its settings still compares as unchanged.
function checkSectionLocks(policies: Policies, before: unknown, after: unknown) {
  const locked = Object.entries(policies).filter(
    ([key, policy]) => key.startsWith(sectionPrefix) && policy?.state === 'locked',
  )
  if (!locked.length) return
  const byId = (composition: unknown) =>
    new Map(
      compositionSections(prepareForSave(structuredClone(composition ?? null))).map((section) => [
        String(section?.props?.id),
        section,
      ]),
    )
  const old = byId(before)
  const next = byId(after)
  for (const [key, policy] of locked) {
    const id = key.slice(sectionPrefix.length)
    const was = old.get(id)
    if (!was) continue
    const now = next.get(id)
    if (!now || comparable(now) !== comparable(was))
      throw new APIError(sectionLockedMessage(sectionLabel(was), policy), 423, { section: id })
  }
}
function comparable(value: unknown): string {
  const normalize = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(normalize)
    if (!v || typeof v !== 'object') return v ?? null
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, normalize(item)]),
    )
  }
  return JSON.stringify(normalize(value))
}
// A record's form (Page settings, Block settings…) sends back every field it loaded, including two it
// never edits: the sections, edited in the composer, and approvals and locks, changed only by the
// approval controls. A form opened before someone saved those elsewhere would send older copies:
// putting the sections back as they were, or being refused as a change to the locks. Its save
// carries the version it was opened at, so for an older version the newest stored values (of the
// latest draft, in the language being saved) are kept. Leaving them out is not enough: Payload
// would fill them from the published record or the defaults.
export const formCannotEdit = ['composition', 'protection'] as const
export function keepWhatTheFormCannotEdit(
  data: Record<string, unknown>,
  latest: Record<string, unknown> | undefined,
  req: Pick<PayloadRequest, 'payloadAPI' | 'context'>,
) {
  if (!latest || req.payloadAPI !== 'REST' || req.context.isRestoringVersion) return
  if (typeof data.updatedAt !== 'string' || data.updatedAt === latest.updatedAt) return
  for (const name of formCannotEdit) if (name in latest) data[name] = latest[name]
}
export async function checkProtection({
  data,
  originalDoc,
  req,
  fields,
  restoring = Boolean(req.context.isRestoringVersion),
}: {
  data: Record<string, unknown>
  originalDoc?: Record<string, unknown>
  req: PayloadRequest
  fields: Field[]
  restoring?: boolean
}) {
  requireWritable(req)
  const policies = (originalDoc?.protection || {}) as Policies
  const approved = req.context.policyApproval === policyApproval && canSignOff(req.user)
  // Reviewers never change content; field access already keeps their values out of the form.
  if (
    isReviewer(req.user) &&
    !restoring &&
    'composition' in data &&
    originalDoc &&
    comparable(data.composition) !== comparable(originalDoc.composition)
  )
    throw new APIError('Reviewers can approve content but not change it.', 403)
  // A restored version carries the approval record from its own time. Current approvals and
  // locks always win: restoring content never changes policies.
  if (restoring) delete data.protection
  if ('protection' in data && comparable(data.protection) !== comparable(policies) && !approved)
    throw new APIError('Only the approval controls can change field locks.', 403)
  const next =
    approved && 'protection' in data ? { ...(data.protection as Policies) } : { ...policies }
  if ('composition' in data && originalDoc)
    checkSectionLocks(policies, originalDoc.composition, data.composition)
  for (const field of editableFields(fields)) {
    if (
      !(field.name in data) ||
      comparable(data[field.name]) === comparable(originalDoc?.[field.name])
    )
      continue
    if (policies[field.name]?.state === 'locked')
      throw new APIError(lockedMessage(field.label, policies[field.name]), 423, {
        field: field.name,
      })
    // Imported content is reviewed after the import, so it is not stamped as approved.
    if (req.context.designosImport) continue
    // A reviewer's sign-off (factual review, verification) is not a content edit.
    if (isReviewer(req.user)) continue
    if (canPublish(req.user) && !approved)
      next[field.name] = { state: 'approved', by: req.user!.email, at: new Date().toISOString() }
    // An AI or contributor change is not an approval: the field returns to an editable default
    // until an editor approves it.
    else if (needsApproval(req.user) && policies[field.name]?.state === 'approved')
      next[field.name] = { state: 'default', by: req.user!.email, at: new Date().toISOString() }
  }
  data.protection = next
  return data
}
function protectionFields(): Field[] {
  return [
    {
      name: 'protection',
      type: 'json',
      defaultValue: {},
      admin: { hidden: true },
      access: { read: ({ req }) => Boolean(req.user) },
    },
    {
      name: 'approvalControls',
      type: 'ui',
      admin: { components: { Field: '/src/editor/ProtectionPanel#ProtectionPanel' } },
    },
  ]
}
// Whether a collection has sign-offs a reviewer can tick (Claims reviewed, fact verification).
function hasSignOffs(fields: Field[]): boolean {
  return fields.some((field) =>
    'name' in field && field.name
      ? field.type !== 'ui' && field.access?.update === signOffField
      : field.type === 'tabs'
        ? field.tabs.some((tab) => hasSignOffs(tab.fields))
        : 'fields' in field && hasSignOffs(field.fields),
  )
}
export function protectCollection(config: CollectionConfig): CollectionConfig {
  const reviewable = hasSignOffs(config.fields)
  return {
    ...config,
    access: {
      ...config.access,
      // Roles: src/lib/roles.ts. Reviewers and read-only AI create nothing.
      create: (args) =>
        readOnlyAI(args.req.user) || codePreview() || !canEdit(args.req.user)
          ? false
          : (config.access?.create?.(args) ?? Boolean(args.req.user)),
      // Reviewers update only where there is something to sign off; field access keeps
      // everything else read-only for them (lockAware).
      update: (args) =>
        readOnlyAI(args.req.user) ||
        codePreview() ||
        !(canEdit(args.req.user) || (reviewable && isReviewer(args.req.user)))
          ? false
          : (config.access?.update?.(args) ?? Boolean(args.req.user)),
      // Only administrators and editors delete: never AI, contributors or reviewers.
      delete: (args) =>
        !canPublish(args.req.user)
          ? false
          : (config.access?.delete?.(args) ?? Boolean(args.req.user)),
      read: ['media', 'fonts'].includes(config.slug)
        ? config.access?.read
        : ({ req }) => Boolean(req.user),
    },
    fields: [...lockAware(config.fields), ...protectionFields()],
    hooks: {
      ...config.hooks,
      afterChange: [...(config.hooks?.afterChange || []), restoreKeptFiles],
      afterDelete: [...(config.hooks?.afterDelete || []), restoreKeptFiles],
      beforeOperation: [
        ...(config.hooks?.beforeOperation || []),
        async ({ req, operation, args }) => {
          if (['create', 'update', 'delete', 'restoreVersion'].includes(operation))
            requireWritable(req)
          // Restoring an old version changes content, which reviewers never do.
          if (operation === 'restoreVersion' && req.user && !canEdit(req.user))
            throw new APIError('Reviewers can approve content but not change it.', 403)
          if (
            ['media', 'fonts'].includes(config.slug) &&
            ['create', 'update'].includes(operation) &&
            req.file &&
            !(args as { overwriteExistingFiles?: boolean }).overwriteExistingFiles
          )
            await avoidReleasedName(req, config.slug as 'media' | 'fonts')
          if (['update', 'delete', 'restoreVersion'].includes(operation)) {
            const tx = await req.transactionID
            if (tx) await advisoryLock(req, 742193802)
            // Images and fonts can be replaced or deleted, one at a time or in bulk. Files a
            // saved release shows are kept for it (see keepReleasedFiles and the Blob adapter).
            const id = 'id' in args ? args.id : undefined
            if (
              ['media', 'fonts'].includes(config.slug) &&
              operation === 'update' &&
              id &&
              req.file
            )
              await keepReleasedFiles(req, config.slug as 'media' | 'fonts', id)
          }
          return args
        },
      ],
      beforeChange: [
        async ({ data, originalDoc, req }) => {
          const latest = originalDoc?.id
            ? await req.payload.findByID({
                collection: config.slug as 'pages',
                id: originalDoc.id,
                draft: true,
                depth: 0,
                req,
              })
            : originalDoc
          if (originalDoc?.id && ['media', 'fonts'].includes(config.slug))
            await protectBrandAsset(req, config.slug as 'media' | 'fonts', originalDoc.id)
          keepWhatTheFormCannotEdit(data, latest, req)
          const checked = await checkProtection({
            data,
            originalDoc: latest,
            req,
            fields: config.fields,
          })
          // A record shown by locked content (an image, a reusable block, a team member in a
          // section) is part of what the owner locked: AI accounts cannot change it. People can,
          // and the Approvals & locks panel tells them where it is used.
          if (isAI(req.user) && originalDoc?.id && shownInline(config.slug)) {
            const uses = await lockedUses(
              req.payload,
              { collection: config.slug, id: originalDoc.id },
              req,
            )
            if (uses.length)
              throw new APIError(
                `This is shown by locked content (${describeUses(uses)}). Ask its owner to unlock it in Approvals & locks before changing it.`,
                423,
              )
          }
          return checked
        },
        resetApprovalsOnAIEdit,
        ...(config.hooks?.beforeChange || []),
      ],
      beforeDelete: [
        ...(config.hooks?.beforeDelete || []),
        async ({ req, id }) => {
          const doc = await req.payload.findByID({
            collection: config.slug as 'pages',
            id,
            depth: 0,
            draft: true,
            req,
          })
          const locked = Object.entries((doc.protection || {}) as Policies)
            .filter(([, policy]) => policy.state === 'locked')
            .map(([name]) => {
              if (name.startsWith(sectionPrefix))
                return sectionLabel(
                  compositionSections(doc.composition).find(
                    (section) => String(section?.props?.id) === name.slice(sectionPrefix.length),
                  ),
                )
              const field = editableFields(config.fields).find((item) => item.name === name)
              return quoted(field?.label || name)
            })
          if (locked.length)
            throw new APIError(
              `This has locked content (${locked.join(', ')}). Unlock it before deleting this.`,
              423,
            )
          if (shownInline(config.slug)) {
            const uses = await lockedUses(req.payload, { collection: config.slug, id }, req)
            if (uses.length)
              throw new APIError(
                `This is shown by locked content (${describeUses(uses)}). Unlock that first, or remove it from there, before deleting this.`,
                423,
              )
          }
          if (['media', 'fonts'].includes(config.slug)) {
            await protectBrandAsset(req, config.slug as 'media' | 'fonts', id)
            await keepReleasedFiles(req, config.slug as 'media' | 'fonts', id)
          }
        },
      ],
    },
  }
}
export function protectGlobal(config: GlobalConfig): GlobalConfig {
  return {
    ...config,
    access: {
      ...config.access,
      read: ({ req }) => Boolean(req.user),
      // Reviewers read settings; approvals go through the approval controls.
      update: (args) =>
        readOnlyAI(args.req.user) || codePreview() || !canEdit(args.req.user)
          ? false
          : (config.access?.update?.(args) ?? Boolean(args.req.user)),
    },
    fields: [...lockAware(config.fields), ...protectionFields()],
    hooks: {
      ...config.hooks,
      beforeOperation: [
        ...(config.hooks?.beforeOperation || []),
        async ({ args, operation, req }) => {
          if (['update', 'restoreVersion'].includes(operation)) requireWritable(req)
          // Payload restores globals directly in the adapter, skipping beforeChange.
          if (operation === 'restoreVersion') {
            await advisoryLock(req, 742193802)
            const current = await req.payload.findGlobal({
              slug: config.slug as 'theme',
              depth: 0,
              req,
            })
            const saved = await req.payload.findGlobalVersionByID({
              slug: config.slug as 'theme',
              id: args.id,
              depth: 0,
              req,
            })
            await checkProtection({
              data: { ...saved.version },
              originalDoc: { ...current },
              req,
              fields: config.fields,
              restoring: true,
            })
            req.context.designosPolicies = current.protection || {}
          }
          return args
        },
      ],
      afterChange: [
        ...(config.hooks?.afterChange || []),
        async ({ doc, req }) => {
          // The adapter wrote the old version's approval record; put the current one back.
          if (!req.context.isRestoringVersion || !req.context.designosPolicies) return doc
          const raw = await req.payload.db.findGlobal({ slug: config.slug, req })
          await req.payload.db.updateGlobal({
            slug: config.slug,
            data: { ...raw, protection: req.context.designosPolicies },
            req,
          })
          return { ...doc, protection: req.context.designosPolicies }
        },
      ],
      beforeChange: [
        async ({ data, originalDoc, req }) => {
          const tx = await req.transactionID
          if (tx) await advisoryLock(req, 742193802)
          const latest = await req.payload.findGlobal({
            slug: config.slug as 'theme',
            depth: 0,
            req,
          })
          return checkProtection({
            data,
            originalDoc: { ...originalDoc, ...latest },
            req,
            fields: config.fields,
          })
        },
        ...(config.hooks?.beforeChange || []),
      ],
    },
  }
}
