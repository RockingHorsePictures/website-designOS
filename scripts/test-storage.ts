// Loads the configuration the way a hosted site with Vercel Blob does, and checks that every
// upload collection can be read: the storage plugin's fields must exist in the migrations too.
import assert from 'node:assert/strict'
process.env.BLOB_READ_WRITE_TOKEN ||= 'vercel_blob_rw_teststore_not-a-real-token'
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const payload = await getPayload({ config })
const uploads = payload.config.collections.filter((c) => c.upload).map((c) => c.slug)
assert(uploads.includes('media') && uploads.includes('fonts'))
for (const collection of uploads) {
  const fields = payload.collections[collection].config.flattenedFields.map((f) => f.name)
  assert(fields.includes('_objectKey'), `${collection} has the storage plugin's fields`)
  await payload.find({ collection, limit: 1, depth: 0 })
}
console.log(`PASS: with Blob storage, every upload collection (${uploads.join(', ')}) can be read.`)
process.exit(0)
