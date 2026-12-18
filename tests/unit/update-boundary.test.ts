import { describe, expect, it } from 'vitest'
import {
  applyBoundary,
  isProductOnly,
  undeclaredCustomisations,
} from '../../scripts/update-boundary.mjs'

// What updates may change on a site (scripts/update-boundary.mjs).
describe('update boundary', () => {
  const shot = 'tests/e2e/visual.spec.ts-snapshots/fixture-390-desktop-linux.png'
  it("keeps Design OS's own records and reviewed screenshots out of sites", () => {
    expect(isProductOnly('docs/ROADMAP_1.0.md')).toBe(true)
    expect(isProductOnly(shot)).toBe(true)
    expect(isProductOnly('tests/e2e/visual.spec.ts')).toBe(false)
    // The upgrade rehearsal needs Design OS's release tags.
    expect(isProductOnly('rehearsal/run.mjs')).toBe(true)
    expect(isProductOnly('.github/workflows/upgrade-rehearsal.yml')).toBe(true)
    expect(isProductOnly('.github/workflows/ci.yml')).toBe(false)
    const plan = {
      changes: [
        { path: shot, action: 'write' },
        { path: 'tests/e2e/visual.spec.ts', action: 'write' },
      ],
      conflicts: [shot],
    }
    expect(applyBoundary(plan, {}, { owned: [], deleted: [] })).toEqual({
      changes: [{ path: 'tests/e2e/visual.spec.ts', action: 'write' }],
      conflicts: [],
      review: [],
    })
  })
  it("doesn't report a site's own screenshots as an undeclared customisation", () => {
    expect(
      undeclaredCustomisations({ [shot]: 'a' }, { [shot]: 'b' }, [], { owned: [], deleted: [] }),
    ).toEqual([])
  })
})
