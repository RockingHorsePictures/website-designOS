// What the tests exercised, against everything there is: every route, collection, global, section
// and AI tool (docs/TESTING.md "Coverage"). The tests record what they reach while
// DESIGNOS_COVERAGE_FILE is set (src/lib/test-coverage.ts); run this after them, against the same
// build. Anything never reached fails the check, unless tests/coverage-exceptions.json says why it
// can't be; an exception for something now reached, or gone, fails too, so the list stays true.
//
//   DESIGNOS_COVERAGE_FILE=<file> npm run test:coverage
import nextEnv from '@next/env'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { appRoutes, matchRoute } from './coverage-routes'

nextEnv.loadEnvConfig(process.cwd())

const kinds = ['route', 'collection', 'global', 'section', 'tool'] as const
type Kind = (typeof kinds)[number]
const titles: Record<Kind, string> = {
  route: 'Routes',
  collection: 'Collections',
  global: 'Globals',
  section: 'Sections',
  tool: 'AI tools',
}

const file = process.env.DESIGNOS_COVERAGE_FILE
if (!file || !existsSync(file)) {
  console.error(
    'No coverage record. Run the tests with DESIGNOS_COVERAGE_FILE set to a file, then this.',
  )
  process.exit(1)
}

// What there is: the app's routes, from the build the tests ran against.
const manifest = path.resolve('.next/app-path-routes-manifest.json')
if (!existsSync(manifest)) {
  console.error('No build to compare with: run npm run build, then the tests, then this.')
  process.exit(1)
}
const routes = appRoutes(Object.keys(JSON.parse(readFileSync(manifest, 'utf8'))))
const { default: configPromise } = await import('../payload.config')
const config = await configPromise
// Payload's own collections and globals (preferences, migrations, locks, jobs) are Payload's to test.
const own = (slug: string) => !slug.startsWith('payload-')
const collections = config.collections.map((c) => c.slug).filter(own)
const globals = config.globals.map((g) => g.slug).filter(own)
const { sectionSchemas } = await import('../src/editor/registry/schema')
const sections = Object.keys(sectionSchemas)
const tools = [
  ...readFileSync(path.resolve('scripts/mcp.mjs'), 'utf8').matchAll(/^ {4}name: '([a-z_]+)',$/gm),
].map((m) => m[1])
const all: Record<Kind, string[]> = {
  route: routes.map((r) => r.name),
  collection: collections,
  global: globals,
  section: sections,
  tool: tools,
}

// What the tests reached, and how (methods for routes, operations for collections and globals).
const reached: Record<Kind, Map<string, Set<string>>> = Object.fromEntries(
  kinds.map((k) => [k, new Map()]),
) as never
const note = (kind: Kind, name: string, how = '') => {
  const set = reached[kind].get(name) || new Set<string>()
  if (how) set.add(how)
  reached[kind].set(name, set)
}
const publicFiles = path.resolve('public')
for (const line of readFileSync(file, 'utf8').split('\n')) {
  const [kind, value] = line.split('\t')
  if (!value) continue
  if (kind === 'route') {
    const [method, address] = value.split(' ')
    const served = matchRoute(routes, address)
    if (served) note('route', served, method)
    // A file in public/ is served as it is, by no route.
    else if (!existsSync(path.join(publicFiles, decodeURIComponent(address))))
      note('route', '/_not-found', method)
  } else if (kind === 'collection' || kind === 'global') {
    const [slug, operation] = value.split(':')
    note(kind, slug, operation)
  } else if (kind === 'section' || kind === 'tool') note(kind, value)
}

const exceptionsFile = path.resolve('tests/coverage-exceptions.json')
const exceptions = JSON.parse(readFileSync(exceptionsFile, 'utf8')) as Partial<
  Record<Kind, Record<string, string>>
>

const problems: string[] = []
const lines = ['# Test coverage', '']
lines.push('| | Reached | Excepted | Missing |', '| --- | --- | --- | --- |')
const details: string[] = []
for (const kind of kinds) {
  const excepted = exceptions[kind] || {}
  const missing = all[kind].filter((name) => !reached[kind].has(name) && !(name in excepted))
  for (const name of missing) problems.push(`${titles[kind]}: ${name} was never reached.`)
  for (const name of Object.keys(excepted)) {
    if (!all[kind].includes(name))
      problems.push(`${titles[kind]}: the exception for ${name} names something that is gone.`)
    else if (reached[kind].has(name))
      problems.push(`${titles[kind]}: ${name} is now reached; remove its exception.`)
  }
  const count = all[kind].filter((name) => reached[kind].has(name)).length
  lines.push(
    `| ${titles[kind]} | ${count} of ${all[kind].length} | ${Object.keys(excepted).length} | ${missing.length} |`,
  )
  details.push('', `## ${titles[kind]}`, '')
  for (const name of [...all[kind]].sort()) {
    const how = [...(reached[kind].get(name) || [])].sort().join(', ')
    details.push(
      reached[kind].has(name)
        ? `- ${name}${how ? ` (${how})` : ''}`
        : name in excepted
          ? `- ${name}: not reached. ${excepted[name]}`
          : `- **${name}: never reached**`,
    )
  }
}
const report = [...lines, ...details, ''].join('\n')
mkdirSync('test-results', { recursive: true })
writeFileSync('test-results/coverage.md', report)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report)
console.log(lines.join('\n'))
console.log('\nThe full list: test-results/coverage.md')
if (problems.length) {
  console.error(`\n${problems.join('\n')}`)
  console.error(
    '\nAdd a test that reaches each, or, when no test can, say why in tests/coverage-exceptions.json.',
  )
  process.exit(1)
}
process.exit(0)
