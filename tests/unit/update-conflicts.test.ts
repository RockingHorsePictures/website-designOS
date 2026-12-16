import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  settlePending,
  unresolvedMessage,
  upstreamCopies,
} from '../../scripts/update-conflicts.mjs'

describe('Design OS update conflicts', () => {
  // Runs in every site's CI: an update merged with unmerged changes fails the tests.
  it('this site has no unmerged update changes', () => {
    const copies = upstreamCopies(process.cwd())
    expect(copies, copies.length ? unresolvedMessage(copies) : '').toEqual([])
  })

  it('finds upstream copies anywhere except dependencies and build output', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'designos-conflicts-'))
    try {
      for (const dir of ['src/app', 'node_modules/x', '.next'])
        mkdirSync(path.join(root, dir), { recursive: true })
      writeFileSync(path.join(root, 'src/app/page.tsx.designos-upstream'), '')
      writeFileSync(path.join(root, 'package.json.designos-upstream'), '')
      writeFileSync(path.join(root, 'node_modules/x/a.designos-upstream'), '')
      writeFileSync(path.join(root, '.next/b.designos-upstream'), '')
      expect(upstreamCopies(root)).toEqual([
        'package.json.designos-upstream',
        'src/app/page.tsx.designos-upstream',
      ])
      expect(unresolvedMessage(['src/app/page.tsx.designos-upstream'])).toContain(
        'src/app/page.tsx (the update’s version is in src/app/page.tsx.designos-upstream)'.replace(
          '’',
          "'",
        ),
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('keeps the old baseline until a person has merged the change', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'designos-conflicts-'))
    try {
      writeFileSync(path.join(root, 'a.ts.designos-upstream'), '')
      const pending = [
        { path: 'a.ts', release: 'v2.0.0', base: 'A1', upstream: 'A2' },
        { path: 'b.ts', release: 'v2.0.0', base: 'B1', upstream: 'B2' },
        { path: 'new.ts', release: 'v2.0.0', base: null, upstream: 'N2' },
        {
          path: '.github/workflows/ci.yml',
          release: 'v2.0.0',
          base: 'W1',
          upstream: 'W2',
          workflow: true,
        },
        {
          path: '.github/workflows/x.yml',
          release: 'v2.0.0',
          base: 'X1',
          upstream: 'X2',
          workflow: true,
        },
      ]
      writeFileSync(path.join(root, 'new.ts.designos-upstream'), '')
      const { baseline, unresolved } = settlePending(
        pending,
        {
          'a.ts': 'A2',
          'b.ts': 'B2',
          'new.ts': 'N2',
          '.github/workflows/ci.yml': 'W2',
          '.github/workflows/x.yml': 'X2',
          'c.ts': 'C2',
        },
        root,
        { '.github/workflows/ci.yml': 'W1', '.github/workflows/x.yml': 'X2' },
      )
      expect(baseline).toEqual({
        'a.ts': 'A1',
        'b.ts': 'B2',
        '.github/workflows/ci.yml': 'W1',
        '.github/workflows/x.yml': 'X2',
        'c.ts': 'C2',
      })
      expect(unresolved).toEqual(['a.ts', 'new.ts', '.github/workflows/ci.yml'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
