// One version source: package.json. Every other copy is written from it and checked by
// tests/unit/version.test.ts.
//   npm run version:set -- 1.0.0   set the version everywhere (then commit)
//   npm run version:check          list copies that disagree (exit 1)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const json = (root, file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'))
const installURL = /releases\/download\/v[^/]+\/design-os-installer-[^"'\s)]+\.tgz/g
const urlFor = (version) => `releases/download/v${version}/design-os-installer-${version}.tgz`

// Every copy of the version, as [where, value]. Files a checkout doesn't have are skipped.
export function versionCopies(root) {
  const copies = []
  const add = (file, read) => {
    if (existsSync(path.join(root, file))) copies.push(...read(json(root, file)))
  }
  add('package-lock.json', (j) => [
    ['package-lock.json version', j.version],
    ['package-lock.json packages[""].version', j.packages?.['']?.version],
  ])
  add('designos-release.json', (j) => [['designos-release.json version', j.version]])
  add('installer/package.json', (j) => [['installer/package.json version', j.version]])
  add('installer/release.json', (j) => [
    ['installer/release.json version', j.version],
    ['installer/release.json ref', String(j.ref).replace(/^v/, '')],
  ])
  const guide = path.join(root, 'docs/NEW_SITE.md')
  if (existsSync(guide))
    for (const match of readFileSync(guide, 'utf8').matchAll(installURL))
      copies.push(['docs/NEW_SITE.md installer link', match[0].split('/')[2].slice(1)])
  return copies
}

export function versionProblems(root) {
  const version = json(root, 'package.json').version
  const problems = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)
    ? []
    : [`package.json version "${version}" is not a release version (x.y.z).`]
  for (const [where, value] of versionCopies(root))
    if (value !== version)
      problems.push(`${where} is "${value}", but package.json says "${version}".`)
  return problems
}

const keepFormat = (file, update) => {
  const text = readFileSync(file, 'utf8')
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const next = update(text.replace(/\r\n/g, '\n'))
  writeFileSync(file, next.replace(/\n/g, eol))
}
const setJSON = (root, file, change) => {
  const target = path.join(root, file)
  if (!existsSync(target)) return
  keepFormat(target, (text) => {
    const data = JSON.parse(text)
    change(data)
    return `${JSON.stringify(data, null, 2)}\n`
  })
}

export function setVersion(root, version) {
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version))
    throw new Error(`"${version}" is not a release version (x.y.z).`)
  setJSON(root, 'package.json', (j) => (j.version = version))
  setJSON(root, 'package-lock.json', (j) => {
    j.version = version
    if (j.packages?.['']) j.packages[''].version = version
  })
  setJSON(root, 'designos-release.json', (j) => (j.version = version))
  setJSON(root, 'installer/package.json', (j) => (j.version = version))
  setJSON(root, 'installer/release.json', (j) => {
    j.version = version
    j.ref = `v${version}`
  })
  const guide = path.join(root, 'docs/NEW_SITE.md')
  if (existsSync(guide)) keepFormat(guide, (text) => text.replace(installURL, urlFor(version)))
  return versionProblems(root)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [command, version] = process.argv.slice(2)
  const root = process.cwd()
  const problems =
    command === 'set' && version
      ? setVersion(root, version)
      : command === 'check'
        ? versionProblems(root)
        : null
  if (!problems) {
    console.error('Usage: node scripts/version.mjs set <x.y.z> | check')
    process.exit(2)
  }
  for (const problem of problems) console.error(problem)
  if (!problems.length)
    console.log(`Version ${json(root, 'package.json').version} everywhere it is recorded.`)
  process.exit(problems.length ? 1 : 0)
}
