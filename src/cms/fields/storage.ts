import { randomBytes } from 'node:crypto'
import type { CollectionBeforeChangeHook, Field, FieldAccess } from 'payload'

// The Blob storage plugin (Payload 3.96+) stores each upload's object folder in `_objectKey`. It
// adds the field only when Blob is configured, so without this a site's schema would differ
// between local development and hosting, and hosted sites would query a column no migration made.
// Declaring it on every upload collection keeps one schema everywhere; the plugin replaces this
// definition with its own (src/cms/storage/vercel-blob-oidc.ts restores the read rule below).
export const objectKeyRead: FieldAccess = ({ req }) => Boolean(req.user)
export const objectKeyField: Field = {
  name: '_objectKey',
  type: 'text',
  access: { read: objectKeyRead },
  admin: {
    disableBulkEdit: true,
    disableGroupBy: true,
    disableListColumn: true,
    disableListFilter: true,
    hidden: true,
    readOnly: true,
  },
}

export const blobConfigured = () =>
  Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)

// Blob files are public objects, so a predictable address would let anyone who knows the store
// fetch images and fonts that no release shows yet. Every file therefore goes into its own random
// folder (`<key>/<filename>`), chosen here by the server: a new upload or a replaced file gets a
// fresh one, and nothing a client sends can choose or change it. Files stored before this keep
// their folder (none), so existing sites keep working unchanged.
export const assignObjectKey: CollectionBeforeChangeHook = ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const previous =
    operation === 'update' && typeof originalDoc?._objectKey === 'string'
      ? originalDoc._objectKey
      : null
  const newFile = operation === 'create' || Boolean(req.file)
  data._objectKey = blobConfigured() && newFile ? randomBytes(16).toString('hex') : previous
  return data
}
