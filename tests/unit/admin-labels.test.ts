import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Phase 3 wording: the live site's admin says "Live site", not "Production workspace".
describe('environment badge', () => {
  afterEach(() => vi.unstubAllEnvs())
  const badge = async () => {
    vi.resetModules()
    const { EnvironmentBadge } = await import('../../src/editor/Workspace')
    return renderToStaticMarkup(createElement(EnvironmentBadge))
  }
  it('names the live site and the local workspace plainly', async () => {
    vi.stubEnv('SITE_ENV', 'production')
    expect(await badge()).toContain('Live site')
    expect(await badge()).not.toContain('Production workspace')
    vi.stubEnv('SITE_ENV', 'local')
    expect(await badge()).toContain('Local workspace')
  })
})
