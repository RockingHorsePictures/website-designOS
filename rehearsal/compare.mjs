// The upgrade rehearsal's content check: everything a site had before an update is still there
// after it, unchanged. An update may add fields (new features), never change or drop a value.
// Returns a readable line for each difference (empty when the content survived).
const ignored = new Set(['updatedAt'])
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function contains(before, after, where, out) {
  if (isObject(before)) {
    if (!isObject(after))
      return void out.push(`${where}: was an object, now ${JSON.stringify(after)}`)
    for (const [key, value] of Object.entries(before))
      if (!ignored.has(key)) contains(value, after[key], `${where}.${key}`, out)
  } else if (Array.isArray(before)) {
    if (!Array.isArray(after) || after.length !== before.length)
      return void out.push(
        `${where}: had ${before.length} items, now ${Array.isArray(after) ? after.length : JSON.stringify(after)}`,
      )
    before.forEach((value, i) => contains(value, after[i], `${where}[${i}]`, out))
  } else if (before !== after && !(before === null && after === undefined))
    out.push(`${where}: ${JSON.stringify(before)} → ${JSON.stringify(after)}`)
}

export function compareContent(before, after, limit = 50) {
  const out = []
  for (const [slug, docs] of Object.entries(before.collections)) {
    const now = after.collections[slug]
    if (!now) {
      out.push(`${slug}: the collection is gone`)
      continue
    }
    const byId = new Map(now.map((doc) => [doc.id, doc]))
    for (const doc of docs) {
      const match = byId.get(doc.id)
      if (!match) out.push(`${slug} ${doc.id}: the record is gone`)
      else contains(doc, match, `${slug} ${doc.id}`, out)
    }
  }
  for (const [slug, value] of Object.entries(before.globals)) {
    if (!(slug in after.globals)) out.push(`${slug}: the global is gone`)
    else contains(value, after.globals[slug], slug, out)
  }
  return out.length > limit ? [...out.slice(0, limit), `…and ${out.length - limit} more`] : out
}
