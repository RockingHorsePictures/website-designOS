import type { Field } from 'payload'

// The Blob storage plugin (Payload 3.96+) stores each upload's object folder in `_objectKey`. It
// adds the field only when Blob is configured, so without this a site's schema would differ
// between local development and hosting, and hosted sites would query a column no migration made.
// Declaring it on every upload collection keeps one schema everywhere; the plugin replaces this
// definition with its own identical one when it is active.
export const objectKeyField: Field = {
  name: '_objectKey',
  type: 'text',
  admin: {
    disableBulkEdit: true,
    disableGroupBy: true,
    disableListColumn: true,
    disableListFilter: true,
    hidden: true,
    readOnly: true,
  },
}
