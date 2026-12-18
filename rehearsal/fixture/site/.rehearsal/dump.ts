// Upgrade rehearsal: every record and global, in every language, as JSON, so the content before
// and after the update can be compared (rehearsal/run.mjs). Read-only.
//   npx tsx .rehearsal/dump.ts <file.json>
import nextEnv from '@next/env'
import { writeFileSync } from 'node:fs'

nextEnv.loadEnvConfig(process.cwd())
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const payload = await getPayload({ config })
try {
  const out: { collections: Record<string, unknown[]>; globals: Record<string, unknown> } = {
    collections: {},
    globals: {},
  }
  for (const collection of payload.config.collections) {
    if (collection.slug.startsWith('payload-')) continue
    const result = await payload.find({
      collection: collection.slug as never,
      depth: 0,
      locale: 'all' as never,
      pagination: false,
      sort: 'id',
      overrideAccess: true,
    })
    out.collections[collection.slug] = result.docs
  }
  for (const global of payload.config.globals)
    out.globals[global.slug] = await payload.findGlobal({
      slug: global.slug as never,
      depth: 0,
      locale: 'all' as never,
      overrideAccess: true,
    })
  writeFileSync(process.argv[2], JSON.stringify(out, null, 2))
} finally {
  await payload.destroy()
}
process.exit(0)
