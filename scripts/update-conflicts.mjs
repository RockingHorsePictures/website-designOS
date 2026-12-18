// Update conflicts that a person still has to merge (docs/DEPLOY.md, "Updates").
// When an update and a site both changed a file, the updater keeps the site's version and saves
// the release's beside it as `<file>.designos-upstream`. Until someone merges it and deletes that
// copy, production builds and the tests fail, and designos-conflicts.json keeps the file's old
// baseline, so the next update offers the release's change again instead of losing it.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const upstreamSuffix = '.designos-upstream'
export const conflictsFile = 'designos-conflicts.json'
const skipped = new Set(['node_modules', '.git', '.next', '.designos', 'media', 'font-files'])

// Every `<file>.designos-upstream` copy in the site, as repository paths.
export function upstreamCopies(root = process.cwd()) {
  const found = []
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skipped.has(entry.name)) continue
      const name = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(path.join(dir, entry.name), name)
      else if (entry.name.endsWith(upstreamSuffix)) found.push(name)
    }
  }
  walk(root, '')
  return found.sort()
}

export function unresolvedMessage(copies) {
  return `\nThis site has Design OS update changes that haven't been merged yet:\n${copies.map((c) => `  - ${c.slice(0, -upstreamSuffix.length)} (the update's version is in ${c})`).join('\n')}\nMerge each update version into your file (or ask Claude Code to "merge the Design OS update conflicts"), delete the ${upstreamSuffix} files and commit. Nothing is deployed until then, so the live site keeps running as it is.\n`
}

// [{ path, release, base, upstream, workflow? }]: base is the baseline hash to keep while
// unresolved (null when the file is new), upstream the release's hash (null when it removes it).
export function readPending(root) {
  const file = path.join(root, conflictsFile)
  if (!existsSync(file)) return []
  const { pendingConflicts = [] } = JSON.parse(readFileSync(file, 'utf8'))
  return pendingConflicts
}

// Before planning an update: an entry is resolved once its upstream copy is gone (or, for a
// workflow file a person copies by hand, once the file matches the release). A resolved file's
// baseline becomes the release's version; an unresolved one keeps its old baseline, so the plan
// offers the release's change again. Returns the baseline to plan from and the unresolved paths.
export function settlePending(pending, baseline, root, current) {
  const next = { ...baseline }
  const unresolved = []
  for (const entry of pending) {
    const resolved = entry.workflow
      ? (current[entry.path] ?? null) === entry.upstream
      : !existsSync(path.join(root, entry.path + upstreamSuffix))
    const hash = resolved ? entry.upstream : entry.base
    if (hash === null || hash === undefined) delete next[entry.path]
    else next[entry.path] = hash
    if (!resolved) unresolved.push(entry.path)
  }
  return { baseline: next, unresolved }
}

// After applying an update: what is still left for a person.
export function writePending(root, entries) {
  const file = path.join(root, conflictsFile)
  if (!entries.length) {
    if (existsSync(file)) rmSync(file)
    return
  }
  writeFileSync(
    file,
    JSON.stringify(
      {
        note: 'Written by the Design OS updater: changes from an update that still need merging by a person. Do not edit.',
        pendingConflicts: entries,
      },
      null,
      2,
    ) + '\n',
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const copies = upstreamCopies()
  if (copies.length) {
    console.error(unresolvedMessage(copies))
    process.exit(1)
  }
  console.log('No unmerged Design OS update changes.')
}
