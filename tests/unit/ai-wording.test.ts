import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The AI tools' environment names and the publishing steps must read the same everywhere an AI
// or a person learns them: skills, subagents, docs and the MCP server. 1.0 renamed the AI
// `preview` environment to `installer-preview-db` (it is not the site Preview) and moved Save to
// Preview and Publish to Live from Overview to the status bar.
const root = process.cwd()
const markdown = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((name) => {
    const file = path.join(dir, name)
    if (statSync(path.join(root, file)).isDirectory()) return markdown(file)
    return name.endsWith('.md') ? [file] : []
  })
const files = [
  ...markdown('.claude'),
  ...markdown('docs').filter((file) => !file.includes('history') && !file.includes('ROADMAP')),
  'AGENTS.md',
  'AI_SITE_CONTRACT.md',
  'START_HERE.md',
  'EDITOR_GUIDE.md',
  'README.md',
]
const stale: [RegExp, string][] = [
  [/`preview` (or|environment|database profile)/, 'the AI `preview` environment'],
  [/ai:(request|health) -- preview\b/, 'the AI `preview` environment'],
  [/environment: ["']preview["']/, 'the AI `preview` environment'],
  [/Overview\s*(→|▸|>)\s*(Save to Preview|Publish)/, 'publishing from Overview'],
  [/Save Preview → Publish\b/, 'the old button names'],
]

describe('AI environment and publishing wording', () => {
  it.each(files)('%s has no stale wording', (file) => {
    const text = readFileSync(path.join(root, file), 'utf8')
    for (const [pattern, what] of stale)
      expect(text.match(pattern)?.[0], `${file} mentions ${what}`).toBeUndefined()
  })

  it('the MCP server writes to live, then local; the installer database only on request', () => {
    const mcp = readFileSync(path.join(root, 'scripts/mcp.mjs'), 'utf8')
    expect(mcp).toContain("? ['live', 'local', 'installer-preview-db']")
    expect(mcp).not.toMatch(/'preview'/)
  })

  it('the CLI still accepts the old name', () => {
    const cli = readFileSync(path.join(root, 'scripts/ai.mjs'), 'utf8')
    expect(cli).toContain("given === 'preview' ? 'installer-preview-db' : given")
  })
})
