import { describe, expect, it } from 'vitest'
import { mergePackageJson } from '../../scripts/upgrade.mjs'

// An update merges package.json entry by entry (scripts/upgrade.mjs).
describe('package.json in an update', () => {
  const base = { name: 'site', type: 'module', scripts: { dev: 'next dev' }, dependencies: {} }
  it('adds a new top-level entry, such as subpath imports, keeping the site’s own', () => {
    const imports = { '#field-widgets': { 'react-server': './a.server.ts', default: './a.ts' } }
    const site = { ...base, scripts: { ...base.scripts, seed: 'tsx seed.ts' } }
    const { merged, conflicts } = mergePackageJson(base, site, { ...base, imports })
    expect(conflicts).toEqual([])
    expect(merged.imports).toEqual(imports)
    expect(merged.scripts).toEqual({ dev: 'next dev', seed: 'tsx seed.ts' })
  })
  it('reports a conflict when the site changed the same import differently', () => {
    const before = { ...base, imports: { '#x': './a.ts' } }
    const { conflicts } = mergePackageJson(
      before,
      { ...base, imports: { '#x': './mine.ts' } },
      { ...base, imports: { '#x': './theirs.ts' } },
    )
    expect(conflicts).toEqual(['imports.#x'])
  })
})
