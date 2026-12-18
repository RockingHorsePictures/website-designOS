import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

// The instructions AI tools follow (AGENTS.md, the contract, skills, subagents and docs) must
// agree with the code: every file, npm script and MCP tool they name exists, and no stale
// environment wording sends an AI to the wrong place. History and the roadmap are left out.
const root = path.resolve(__dirname, '../..')
const walk = (dir: string): string[] =>
  existsSync(path.join(root, dir))
    ? readdirSync(path.join(root, dir)).flatMap((name) => {
        const rel = path.posix.join(dir, name)
        return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel]
      })
    : []
const documents = [
  'AGENTS.md',
  'START_HERE.md',
  'AI_SITE_CONTRACT.md',
  'README.md',
  'EDITOR_GUIDE.md',
  ...walk('.claude/skills'),
  ...walk('.claude/agents'),
  ...walk('docs').filter((f) => !f.startsWith('docs/history/') && f !== 'docs/ROADMAP_1.0.md'),
].filter((f) => f.endsWith('.md') && existsSync(path.join(root, f)))
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const lines = (file: string) => read(file).split(/\r?\n/)
// Every `code` span, with the line it is on.
const spans = (file: string) =>
  lines(file).flatMap((line, i) =>
    [...line.matchAll(/`([^`\n]+)`/g)].map((m) => ({
      text: m[1].trim(),
      at: `${file}:${i + 1}`,
      line,
    })),
  )

const scripts = Object.keys(JSON.parse(read('package.json')).scripts)
const tools = [...read('scripts/mcp.mjs').matchAll(/^ {4}name: '([a-z_]+)',$/gm)].map((m) => m[1])
const placeholder = /[<>*…{}$|]|\.\.\./
// Lines that tell the reader to create a file, or show what a command creates.
const creates = /\b(save (this|it) as|this writes|create[sd]?|add a new)\b/i
// Guides about moving from an older layout name its old paths on purpose; decision records
// describe the code as it was.
const pastLayouts = (file: string) =>
  file.startsWith('docs/adr/') || file === 'docs/MOVING_TO_SRC_SITE.md'
// Database tables share the designos_ prefix with MCP tools.
const tables = new Set(
  [...walk('src'), ...walk('migrations'), ...walk('scripts')]
    .filter((f) => /\.(ts|tsx|mjs)$/.test(f))
    .flatMap((f) => [...read(f).matchAll(/\b(designos_[a-z_]+)\b/g)].map((m) => m[1])),
)

describe('AI instructions agree with the code', () => {
  it('finds the documents and the MCP tools', () => {
    expect(documents.length).toBeGreaterThan(15)
    expect(tools).toEqual(expect.arrayContaining(['cms_read', 'cms_write', 'preview_page']))
  })

  it('names only files and folders that exist', () => {
    const missing: string[] = []
    for (const file of documents.filter((f) => !pastLayouts(f)))
      for (const { text, at, line } of spans(file)) {
        if (creates.test(line)) continue
        const target = text.replace(/[:#].*$/, '').replace(/\/$/, '')
        if (
          !/^(src|scripts|docs|tests|\.claude|\.github|migrations|public)\/[\w./@[\]()-]+$/.test(
            target,
          ) &&
          !/^[A-Z_]+\.md$|^(payload\.config\.ts|package\.json|next\.config\.ts|\.mcp\.json|\.env\.example)$/.test(
            target,
          )
        )
          continue
        if (placeholder.test(target)) continue
        if (!existsSync(path.join(root, target))) missing.push(`${at}: ${text}`)
      }
    expect(missing).toEqual([])
  })

  it('names only npm scripts that exist', () => {
    const missing: string[] = []
    for (const file of documents)
      lines(file).forEach((line, i) => {
        // `npm run ai:*` stands for a family of scripts.
        for (const [, name] of line.matchAll(/npm run ([a-z][\w:-]*\w)(?![\w*:-])/g))
          if (!scripts.includes(name)) missing.push(`${file}:${i + 1}: npm run ${name}`)
      })
    expect(missing).toEqual([])
  })

  it('names only MCP tools that exist', () => {
    const known = new Set(tools)
    const missing: string[] = []
    for (const file of documents)
      for (const { text, at } of spans(file)) {
        const name = text.replace(/\(.*$/, '')
        if (/^(designos|cms)_[a-z_]+$/.test(name) && !known.has(name) && !tables.has(name))
          missing.push(`${at}: ${text}`)
      }
    expect(missing).toEqual([])
  })

  it('uses current environment names', () => {
    const stale = [
      // The old installer database profile is installer-preview-db; "preview" is the site Preview.
      /ai:(request|check|context|health) -- preview\b/,
      /environment["']?:\s*["']preview["']/,
      /`preview` (environment|profile|database)/i,
      /(write|writes|save|saves) (to|into) (the )?`?production`? (environment|profile|database)/i,
      /environment["']?:\s*["']production["']/,
      // Approvals come from the live site; installer accounts only exist on older sites.
      /Production approvals/i,
      /installer-provisioned accounts/i,
      // `local` is for development, not the fallback when the owner has AI edits off.
      /AI edit(s|ing)[^.]*(off|otherwise)[^.]*write to `local`/i,
    ]
    const found: string[] = []
    for (const file of documents)
      lines(file).forEach((line, i) => {
        for (const pattern of stale)
          if (pattern.test(line)) found.push(`${file}:${i + 1}: ${line.trim()}`)
      })
    expect(found).toEqual([])
  })
})
