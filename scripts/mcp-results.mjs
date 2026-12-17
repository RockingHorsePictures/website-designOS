// Helpers for the MCP server (scripts/mcp.mjs), kept apart so they can be tested.
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

// A read too large to return whole is saved under .designos/tmp (private to this folder, and
// removed after a day), with a summary in its place: how many there are, which page, and each
// record's id and title.
export function saveIfLarge(environment, text, { dir = '.designos/tmp', limit = 40_000 } = {}) {
  if (text.length <= limit) return text
  const result = JSON.parse(text)[environment] ?? {}
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = `${dir}/read-${stamp}-${randomBytes(3).toString('hex')}.json`
  writeFileSync(file, JSON.stringify(result, null, 2), { mode: 0o600 })
  const many = Array.isArray(result.docs)
  return JSON.stringify(
    {
      file,
      note: 'The full result is in this file. Read it, or narrow the request with select, limit or where.',
      ...(many
        ? {
            totalDocs: result.totalDocs,
            page: result.page,
            totalPages: result.totalPages,
            hasNextPage: result.hasNextPage,
          }
        : {}),
      records: (many ? result.docs : [result]).map((doc) => ({
        id: doc.id,
        title: doc.title ?? doc.name ?? doc.filename ?? doc.slug,
        updatedAt: doc.updatedAt,
      })),
    },
    null,
    2,
  )
}

// Saved reads older than a day are removed when the server starts.
export function removeOldReads({ dir = '.designos/tmp', now = Date.now() } = {}) {
  let names = []
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  for (const name of names)
    if (/^read-.*\.json$/.test(name) && now - statSync(`${dir}/${name}`).mtimeMs > 86_400_000)
      rmSync(`${dir}/${name}`, { force: true })
}

// The ids, by collection, that do not exist (`read` returns the records found for some ids),
// and any collection that could not be checked, with why.
export async function findMissing(references, read) {
  const missing = {}
  for (const [collection, ids] of Object.entries(references)) {
    const found = new Set()
    try {
      for (let i = 0; i < ids.length; i += 100)
        for (const doc of await read(collection, ids.slice(i, i + 100))) found.add(doc.id)
      missing[collection] = ids.filter((id) => !found.has(id))
    } catch (error) {
      missing[collection] = ids
      missing.unchecked = [
        ...(missing.unchecked || []),
        `${collection}: ${error instanceof Error ? error.message : String(error)}`,
      ]
    }
  }
  return missing
}
