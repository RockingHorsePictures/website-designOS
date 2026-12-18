import { describe, expect, it } from 'vitest'
import { findByAddress } from '@/lib/site-state'
import type { Snapshot } from '@/lib/releases'

const snapshot = (pages: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
  ({
    version: 1,
    locale: 'en',
    collections: { pages },
    globals: {},
    ...extra,
  }) as unknown as Snapshot

describe('findByAddress', () => {
  const live = snapshot([
    { id: 1, slug: 'home', title: 'Home' },
    { id: 2, slug: 'about', title: 'About' },
  ])
  const preview = snapshot([{ id: 2, slug: 'about-us', title: 'About us' }], {
    collections: {
      pages: [{ id: 2, slug: 'about-us', title: 'About us' }],
      services: [{ id: 7, slug: 'design', title: 'Design' }],
    },
    translations: {
      fr: { collections: { pages: [{ id: 2, slug: 'a-propos', title: 'À propos' }] }, globals: {} },
    },
  })
  const workspace = snapshot([{ id: 3, slug: 'draft-only', title: 'Draft' }])
  const versions = { workspace, preview, live }

  it('reads Live, Preview and workspace addresses from their own versions', () => {
    expect(findByAddress(versions, '/')).toMatchObject({ collection: 'pages', id: '1' })
    expect(findByAddress(versions, '/about')).toMatchObject({ id: '2', title: 'About' })
    // Renamed in Preview: the old address is Live's, the new one Preview's.
    expect(findByAddress(versions, '/preview/about')).toBeNull()
    expect(findByAddress(versions, '/preview/about-us')).toMatchObject({ id: '2' })
    expect(findByAddress(versions, '/workspace-preview/draft-only')).toMatchObject({ id: '3' })
  })

  it('understands collection prefixes and languages', () => {
    expect(findByAddress(versions, '/preview/services/design')).toMatchObject({
      collection: 'services',
      id: '7',
    })
    expect(findByAddress(versions, '/preview/fr/a-propos')).toMatchObject({ id: '2', locale: 'fr' })
  })

  it('finds nothing for unknown addresses or a site with nothing Live', () => {
    expect(findByAddress(versions, '/nowhere')).toBeNull()
    expect(findByAddress({ workspace, preview, live: null }, '/about')).toBeNull()
  })
})
