// Where Design OS (core) ends and a website begins, for updates and starter exports.
//
// - src/site/ belongs to the site. Updates never change or delete anything there; a registry file a
//   site doesn't have yet (one a newer release added) is created, so the code that reads it works.
// - Product-only files (Design OS's own status, roadmap and history, and its reviewed screenshots)
//   never reach a site.
// - designos-overrides.json lists core files a site has taken over ("owned") or removed on purpose
//   ("deleted"), each with a reason. Updates leave them as they are and list upstream changes to
//   them for a person to review.
// - designos-release.json's customisationRoots are where sites may change core files. An update
//   reports any other core file a site changed without declaring it, so customisations either move
//   into src/site, stay in a customisation root, or are declared.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

export const siteRoot = 'src/site/'
export const overridesFile = 'designos-overrides.json'
export const productOnly = [
  'IMPLEMENTATION_STATUS.md',
  'site-workspace.json',
  'docs/ROADMAP_1.0.md',
  'docs/history/',
  // Design OS's own look: a site with its own design makes its own (docs/SECTIONS.md).
  'tests/e2e/visual.spec.ts-snapshots/',
  // The upgrade rehearsal needs Design OS's release tags (rehearsal/README.md).
  'rehearsal/',
  '.github/workflows/upgrade-rehearsal.yml',
]
// Core files sites change as a matter of course, managed by the updater's own merge rules.
const managed = [
  'package.json',
  'package-lock.json',
  'designos-release.json',
  'designos-installation.json',
  'designos-conflicts.json',
  overridesFile,
  'src/migrations/',
  'src/payload-types.ts',
  'src/app/(payload)/admin/importMap.js',
  '.github/',
]

const under = (name, entry) => (entry.endsWith('/') ? name.startsWith(entry) : name === entry)
export const isSiteOwned = (name) => name.startsWith(siteRoot)
export const isProductOnly = (name) => productOnly.some((entry) => under(name, entry))

const validPath = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  !path.isAbsolute(value) &&
  !value.split(/[\\/]/).includes('..') &&
  !value.includes('\\')

// { owned: [{ path, reason }], deleted: [{ path, reason }] }. A folder ends in "/". Throws with a
// readable message when the file is malformed, so an update never guesses.
export function readOverrides(root) {
  const file = path.join(root, overridesFile)
  if (!existsSync(file)) return { owned: [], deleted: [] }
  let data
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new Error(`${overridesFile} is not valid JSON. No files were changed.`)
  }
  const out = { owned: [], deleted: [] }
  for (const kind of ['owned', 'deleted']) {
    const list = data?.[kind] ?? []
    if (!Array.isArray(list))
      throw new Error(`${overridesFile}: "${kind}" must be a list. No files were changed.`)
    for (const entry of list) {
      if (!validPath(entry?.path) || typeof entry?.reason !== 'string' || !entry.reason.trim())
        throw new Error(
          `${overridesFile}: every "${kind}" entry needs a "path" inside the site and a "reason". No files were changed.`,
        )
      out[kind].push({ path: entry.path, reason: entry.reason.trim() })
    }
  }
  return out
}
export function overrideFor(name, overrides) {
  for (const kind of ['owned', 'deleted']) {
    const entry = overrides[kind].find((e) => under(name, e.path))
    if (entry) return { kind, ...entry }
  }
  return null
}

// Applies the boundary to an update plan ({ changes: [{path, action}], conflicts: [path] }).
// `current` holds the site's files ({ path: hash }); returns the plan the updater may carry out
// and, for the pull request, the upstream changes left for review.
export function applyBoundary(plan, current, overrides) {
  const review = []
  const keep = (name, action) => {
    if (isProductOnly(name)) return false
    if (isSiteOwned(name)) return action === 'write' && current[name] === undefined
    const override = overrideFor(name, overrides)
    if (override) {
      review.push({ path: name, kind: override.kind, reason: override.reason })
      return false
    }
    return true
  }
  return {
    changes: plan.changes.filter((c) => keep(c.path, c.action)),
    conflicts: plan.conflicts.filter((name) => keep(name, 'conflict')),
    review: review.sort((a, b) => a.path.localeCompare(b.path)),
  }
}

// Core files the site changed (against its baseline) outside the customisation roots, src/site,
// the updater-managed files and its declared overrides.
export function undeclaredCustomisations(baseline, current, roots, overrides) {
  // A root is a file when its name has an extension (".claude" is a folder).
  const isFile = (r) => path.posix.basename(r).lastIndexOf('.') > 0
  const allowed = [...roots.map((r) => (r.endsWith('/') || isFile(r) ? r : `${r}/`)), ...managed]
  return Object.keys(baseline)
    .filter((name) => current[name] !== baseline[name])
    .filter(
      (name) =>
        !isSiteOwned(name) &&
        !isProductOnly(name) &&
        !name.endsWith('.designos-upstream') &&
        !allowed.some((entry) => under(name, entry)) &&
        !overrideFor(name, overrides),
    )
    .sort()
}
