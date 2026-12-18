import {
  mkdtempSync,
  readFileSync,
  existsSync,
  mkdirSync,
  copyFileSync,
  readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { labelOf, register, scaffoldSection } from '../../scripts/section-scaffold'
import { checkSiteSection, short, text } from '../../src/editor/registry/define'

// npm run section:new: the files it writes and the registry entries it adds. (The generated
// section was also built, tested and shown in the composer and on the site; see
// IMPLEMENTATION_STATUS.md.)
const site = () => {
  const root = mkdtempSync(path.join(tmpdir(), 'section-new-'))
  const sections = path.join(root, 'src', 'site', 'sections')
  mkdirSync(sections, { recursive: true })
  for (const file of ['schemas.ts', 'index.ts'])
    copyFileSync(path.join('src', 'site', 'sections', file), path.join(sections, file))
  return { root, sections }
}

describe('section:new', () => {
  it('names a section from its type', () => {
    expect(labelOf('ProcessTimeline')).toBe('Process timeline')
    expect(labelOf('Awards')).toBe('Awards')
    expect(labelOf('Top10List')).toBe('Top10 list')
  })
  it('writes the section and registers it in both lists', () => {
    const { root, sections } = site()
    const written = scaffoldSection(root, { type: 'ProcessTimeline', category: 'Proof' }, new Set())
    expect(written).toContain('src/site/sections/ProcessTimeline/schema.ts')
    expect(readdirSync(path.join(sections, 'ProcessTimeline')).sort()).toEqual([
      'ProcessTimeline.module.css',
      'ProcessTimeline.test.ts',
      'index.tsx',
      'schema.ts',
    ])
    const schemas = readFileSync(path.join(sections, 'schemas.ts'), 'utf8')
    expect(schemas).toContain("import { processTimelineSchema } from './ProcessTimeline/schema'")
    expect(schemas).toContain('= [processTimelineSchema]')
    const index = readFileSync(path.join(sections, 'index.ts'), 'utf8')
    expect(index).toContain("import { ProcessTimeline } from './ProcessTimeline'")
    expect(index).toContain('= [ProcessTimeline]')
    const schema = readFileSync(path.join(sections, 'ProcessTimeline', 'schema.ts'), 'utf8')
    expect(schema).toContain('category: "Proof"')
    // The generated test compares section types as strings: the site's own types aren't in the
    // core section union TypeScript sees, so a direct `s.type === 'ProcessTimeline'` fails tsc.
    const test = readFileSync(
      path.join(sections, 'ProcessTimeline', 'ProcessTimeline.test.ts'),
      'utf8',
    )
    expect(test).toContain(
      'fixture.content.map((s): string => s.type)).toContain("ProcessTimeline")',
    )
    expect(test).not.toMatch(/s\.type ===/)
    expect(schema).toContain('label: "Process timeline"')
    // A second section joins the end of each list.
    scaffoldSection(root, { type: 'Awards', island: true }, new Set(['ProcessTimeline']))
    expect(readFileSync(path.join(sections, 'schemas.ts'), 'utf8')).toContain(
      '= [processTimelineSchema, awardsSchema]',
    )
    expect(existsSync(path.join(sections, 'Awards', 'Island.tsx'))).toBe(true)
    expect(readFileSync(path.join(sections, 'Awards', 'index.tsx'), 'utf8')).toContain(
      '<AwardsIsland>{content}</AwardsIsland>',
    )
  })
  it('refuses bad or taken names and changes nothing', () => {
    const { root, sections } = site()
    const before = readFileSync(path.join(sections, 'schemas.ts'), 'utf8')
    expect(() => scaffoldSection(root, { type: 'awards' }, new Set())).toThrow(/PascalCase/)
    expect(() => scaffoldSection(root, { type: 'Hero' }, new Set(['Hero']))).toThrow(/already/)
    expect(() =>
      scaffoldSection(root, { type: 'Awards', category: 'Fun' as never }, new Set()),
    ).toThrow(/category/)
    expect(readFileSync(path.join(sections, 'schemas.ts'), 'utf8')).toBe(before)
    expect(existsSync(path.join(sections, 'Awards'))).toBe(false)
  })
  it('adds to lists however they are written', () => {
    const source = "import type { A } from './a'\n\nexport const list: A[] = [\n  one,\n  two,\n]\n"
    const out = register(
      source,
      'export const list: A[] = [',
      'three',
      "import { three } from './three'",
    )
    expect(out).toContain('[one,\n  two, three]')
    expect(out.indexOf('import { three }')).toBeGreaterThan(out.indexOf('import type { A }'))
    expect(() => register('const x = 1', 'export const list: A[] = [', 'y', '')).toThrow()
  })
  it('checks a section example against its schema', () => {
    const definition = {
      type: 'Awards',
      version: 1,
      label: 'Awards',
      category: 'Proof' as const,
      schema: { heading: short, body: text },
      defaults: { heading: '', body: '' },
    }
    expect(() =>
      checkSiteSection({ ...definition, example: { heading: 'A', body: 'B' } }, new Set()),
    ).not.toThrow()
    expect(() =>
      checkSiteSection({ ...definition, example: { heading: 'A', extra: 1 } as never }, new Set()),
    ).toThrow(/example doesn't fit/)
  })
})
