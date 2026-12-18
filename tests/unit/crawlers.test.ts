import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { answerEngineAgents, crawlerReview, trainingAgents } from '../../src/lib/search/crawlers'

// robots.txt names crawlers by purpose. Vendors add and rename them, so each release reviews the
// lists: this fails once the version moves past the last review (docs/OPERATIONS.md).
const version = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version
const parts = (v: string) => v.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0)
const older = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0)
  return false
}
describe('crawler lists', () => {
  it('were reviewed for this release', () => {
    expect(
      older(crawlerReview.version, version),
      `The crawler lists were last reviewed for ${crawlerReview.version}; this is ${version}. Check the vendors' pages in crawlerReview.sources, update src/lib/search/crawlers.ts and its crawlerReview.`,
    ).toBe(false)
    expect(crawlerReview.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(crawlerReview.sources.every((s) => s.startsWith('https://'))).toBe(true)
  })
  it('name each crawler once, in one group, as robots.txt can match it', () => {
    const all = [...answerEngineAgents, ...trainingAgents]
    expect(new Set(all.map((a) => a.toLowerCase())).size).toBe(all.length)
    for (const agent of all) expect(agent).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
  })
  it('cover the major answer engines and training controls', () => {
    for (const agent of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Amzn-SearchBot'])
      expect(answerEngineAgents).toContain(agent)
    for (const agent of [
      'GPTBot',
      'ClaudeBot',
      'Google-Extended',
      'Applebot-Extended',
      'Amazonbot',
    ])
      expect(trainingAgents).toContain(agent)
  })
  it('compares versions as numbers', () => {
    expect(older('0.8.1', '1.0.0')).toBe(true)
    expect(older('0.10.0', '0.9.9')).toBe(false)
    expect(older('1.0.0', '1.0.0')).toBe(false)
  })
})
