// Crawl one website origin and write a deterministic SEO/AEO/GEO/schema/accessibility report.
//   npm run audit -- [url] [--max 200] [--out .designos/audits] [--json]
// Only the given origin is crawled, politely (4 concurrent requests, robots-aware for /admin etc.).
// Protected Vercel previews: set VERCEL_AUTOMATION_BYPASS_SECRET to send the bypass header.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import nextEnv from '@next/env'
import { type SiteReport } from '../src/lib/audit/analyze'
import { crawlSite } from '../src/lib/audit/crawl'

nextEnv.loadEnvConfig(process.cwd())
const args = process.argv.slice(2)
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const target =
  args.find((a) => /^https?:\/\//.test(a)) ||
  process.env.NEXT_PUBLIC_SERVER_URL ||
  'http://localhost:3000'
const origin = new URL(target).origin
const max = Math.min(Number(flag('max') || 200), 2000)
const outDir = flag('out') || '.designos/audits'
const report = await crawlSite({
  origin,
  max,
  onPage: (count) => process.stderr.write(`\r${count} pages crawled`),
})
process.stderr.write('\n')
const production = report.production

function markdown(r: SiteReport) {
  const lines = [
    `# Site audit: ${r.origin}`,
    '',
    `Generated ${r.generatedAt}. ${r.pages.length} pages crawled${production ? '' : ' (non-production: pages are noindex, so launch-only checks were skipped)'}.`,
    '',
    `**Score ${r.summary.score}/100** · ${r.summary.blocker} blockers · ${r.summary.warning} warnings · ${r.summary.recommendation} recommendations`,
    '',
    '| Area | Findings |',
    '| --- | --- |',
    ...Object.entries(r.summary.byArea).map(([a, n]) => `| ${a} | ${n} |`),
    '',
    '## Crawler access',
    '',
    `- Search engines: ${Object.entries(r.robots.search)
      .map(([k, v]) => `${k} ${v ? 'allowed' : 'blocked'}`)
      .join(', ')}`,
    `- AI answer engines: ${Object.entries(r.robots.answerEngines).filter(([, v]) => !v).length ? 'some blocked' : 'allowed'}`,
    `- AI training crawlers: ${Object.values(r.robots.training).some(Boolean) ? 'some allowed' : 'blocked'}`,
    `- llms.txt: ${r.llmsTxt.present ? 'present' : 'missing'} · sitemap: ${r.sitemap.present ? `${r.sitemap.urls.length} URLs` : 'missing'}`,
    '',
  ]
  for (const level of ['blocker', 'warning', 'recommendation'] as const) {
    const items = r.issues.filter((i) => i.level === level)
    if (!items.length) continue
    lines.push(`## ${level[0].toUpperCase()}${level.slice(1)}s (${items.length})`, '')
    const grouped = new Map<string, string[]>()
    for (const i of items) {
      const key = `[${i.area}] ${i.message}`
      grouped.set(key, [...(grouped.get(key) || []), i.url || ''])
    }
    for (const [message, urls] of grouped) {
      const where = urls.filter(Boolean)
      lines.push(
        `- ${message}${where.length ? ` — ${where.length > 3 ? `${where.slice(0, 3).join(', ')} +${where.length - 3} more` : where.join(', ')}` : ''}`,
      )
    }
    lines.push('')
  }
  lines.push(
    '## Pages',
    '',
    '| URL | Status | Title | Words | Schema |',
    '| --- | --- | --- | --- | --- |',
  )
  for (const p of r.pages)
    lines.push(
      `| ${p.url.replace(r.origin, '') || '/'} | ${p.status} | ${p.title.replace(/\|/g, '/').slice(0, 60)} | ${p.words} | ${p.jsonLd.types.join(', ')} |`,
    )
  return lines.join('\n') + '\n'
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const dir = path.join(outDir, `${new URL(origin).host.replace(/[^a-z0-9.-]/gi, '_')}-${stamp}`)
mkdirSync(dir, { recursive: true })
// Full page nodes are large; keep the JSON useful for AI tools without every JSON-LD node.
writeFileSync(
  path.join(dir, 'report.json'),
  JSON.stringify(
    {
      ...report,
      pages: report.pages.map((p) => ({
        ...p,
        jsonLd: { types: p.jsonLd.types, errors: p.jsonLd.errors },
      })),
    },
    null,
    2,
  ),
)
writeFileSync(path.join(dir, 'report.md'), markdown(report))
if (args.includes('--json')) console.log(JSON.stringify({ dir, summary: report.summary }))
else
  console.log(
    `Audit of ${origin}: score ${report.summary.score}/100, ${report.summary.blocker} blockers, ${report.summary.warning} warnings, ${report.summary.recommendation} recommendations.\nReport: ${path.join(dir, 'report.md')}`,
  )
