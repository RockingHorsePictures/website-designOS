import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { CollectionConfig, Config, GlobalConfig } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appRoutes, matchRoute } from '../../scripts/coverage-routes'
import { testCoverage } from '../../src/cms/test-coverage'
import { recordCoverage } from '../../src/lib/test-coverage'

// The coverage record (src/lib/test-coverage.ts, src/cms/test-coverage.ts) and how the report
// finds the route that served an address (scripts/coverage-routes.ts).
let dir: string
let file: string
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'designos-coverage-'))
  file = path.join(dir, 'coverage.txt')
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(dir, { recursive: true, force: true })
})

const lines = () => readFileSync(file, 'utf8').trim().split('\n')

describe('the coverage record', () => {
  it('notes each kind and name, one a line, while a test run asks for it', () => {
    vi.stubEnv('DESIGNOS_COVERAGE_FILE', file)
    recordCoverage('section', 'Hero')
    recordCoverage('route', 'GET /site/[locale]')
    expect(lines()).toEqual(['section\tHero', 'route\tGET /site/[locale]'])
  })

  it('notes nothing otherwise, never on a hosted site, and not while the build prerenders', () => {
    vi.stubEnv('DESIGNOS_COVERAGE_FILE', '')
    recordCoverage('section', 'Hero')
    vi.stubEnv('DESIGNOS_COVERAGE_FILE', file)
    vi.stubEnv('VERCEL', '1')
    recordCoverage('section', 'Hero')
    vi.stubEnv('VERCEL', '')
    vi.stubEnv('NEXT_PHASE', 'phase-production-build')
    recordCoverage('section', 'Hero')
    expect(() => readFileSync(file)).toThrow()
  })

  it('leaves the Payload config as it is unless a test run asks', () => {
    vi.stubEnv('DESIGNOS_COVERAGE_FILE', '')
    const config = { collections: [{ slug: 'pages', fields: [] }] } as unknown as Config
    expect(testCoverage(config)).toBe(config)
  })

  it('notes every operation on a collection or global, after its own hooks', async () => {
    vi.stubEnv('DESIGNOS_COVERAGE_FILE', file)
    const own = vi.fn(({ result }) => result)
    const config = testCoverage({
      collections: [{ slug: 'pages', fields: [], hooks: { afterOperation: [own] } }],
      globals: [{ slug: 'site-settings', fields: [] }],
    } as unknown as Config)
    const pages = config.collections![0] as CollectionConfig
    const hooks = pages.hooks!.afterOperation!
    expect(hooks[0]).toBe(own)
    const result = { docs: [] }
    for (const hook of hooks)
      expect(await hook({ operation: 'find', result } as never)).toBe(result)
    const settings = config.globals![0] as GlobalConfig
    const doc = { id: 1 }
    expect(await settings.hooks!.afterRead![0]({ doc } as never)).toBe(doc)
    expect(await settings.hooks!.afterChange![0]({ doc } as never)).toBe(doc)
    expect(lines()).toEqual([
      'collection\tpages:find',
      'global\tsite-settings:read',
      'global\tsite-settings:update',
    ])
  })
})

describe('the route that serves an address', () => {
  const routes = appRoutes([
    '/_not-found/page',
    '/api/forms/[id]/route',
    '/api/site-health/route',
    '/api/site-health/runs/route',
    '/(payload)/api/[...slug]/route',
    '/(payload)/admin/[[...segments]]/page',
    '/(site)/site/[locale]/page',
    '/(site)/site/[locale]/team/page',
    '/(site)/site/[locale]/team/[slug]/page',
    '/(site)/site/[locale]/[...path]/page',
    '/(draft)/draft/[view]/[locale]/page',
    '/robots.txt/route',
    '/.well-known/security.txt/route',
  ])

  it('names routes by address, without route groups', () => {
    expect(routes.map((r) => r.name)).toContain('/site/[locale]/team/[slug]')
    expect(routes.map((r) => r.name)).toContain('/admin/[[...segments]]')
  })

  it.each([
    ['/api/site-health', '/api/site-health'],
    ['/api/site-health/runs', '/api/site-health/runs'],
    ['/api/forms/12', '/api/forms/[id]'],
    ['/api/pages/12', '/api/[...slug]'],
    ['/api/users/two-factor', '/api/[...slug]'],
    ['/admin', '/admin/[[...segments]]'],
    ['/admin/collections/pages/3', '/admin/[[...segments]]'],
    ['/site/en', '/site/[locale]'],
    ['/site/en/', '/site/[locale]'],
    ['/site/en/team', '/site/[locale]/team'],
    ['/site/en/team/ada', '/site/[locale]/team/[slug]'],
    ['/site/en/about/history', '/site/[locale]/[...path]'],
    ['/draft/preview/fr', '/draft/[view]/[locale]'],
    ['/robots.txt', '/robots.txt'],
    ['/.well-known/security.txt', '/.well-known/security.txt'],
  ])('%s is served by %s', (address, route) => {
    expect(matchRoute(routes, address)).toBe(route)
  })

  it('finds no route for an address the app has none for', () => {
    expect(matchRoute(routes, '/nothing/here')).toBeNull()
  })
})
