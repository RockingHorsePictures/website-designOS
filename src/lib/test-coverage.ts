// What the tests exercised: each route served, collection and global operation, section rendered
// and AI tool called, one line each (`kind<TAB>name`), for `npm run test:coverage`
// (scripts/coverage-report.ts). Only while DESIGNOS_COVERAGE_FILE is set, which only test runs
// set; never on a hosted site, and not while the build prerenders pages (no test is running).
// Sections also render in the composer's browser bundle, so this imports nothing from Node: there
// the setting is never present and nothing is written.
export type CoverageKind = 'route' | 'collection' | 'global' | 'section' | 'tool'

export function coverageFile() {
  if (process.env.VERCEL || process.env.NEXT_PHASE === 'phase-production-build') return ''
  return process.env.DESIGNOS_COVERAGE_FILE || ''
}

export function recordCoverage(kind: CoverageKind, name: string) {
  const file = coverageFile()
  if (!file) return
  try {
    const fs = process.getBuiltinModule?.('node:fs') as typeof import('node:fs') | undefined
    fs?.appendFileSync(file, `${kind}\t${name}\n`)
  } catch {
    // A test run without a writable record still runs its tests.
  }
}
