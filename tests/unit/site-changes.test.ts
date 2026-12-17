import { describe, expect, it } from 'vitest'
import { compareSnapshots } from '@/lib/site-changes'
import type { Snapshot } from '@/lib/releases'

const site = (pages: Record<string, unknown>[], extra: Record<string, unknown> = {}): Snapshot =>
  ({
    version: 1,
    locale: 'en',
    collections: { pages },
    globals: { 'site-settings': { companyName: 'Acme', updatedAt: '1' } },
    ...extra,
  }) as unknown as Snapshot

describe('compareSnapshots', () => {
  it('finds nothing between identical sites, ignoring save bookkeeping and key order', () => {
    const a = site([{ id: 1, title: 'Home', slug: 'home', updatedAt: '1', seo: { a: 1, b: 2 } }])
    const b = site([{ id: 1, slug: 'home', title: 'Home', updatedAt: '2', seo: { b: 2, a: 1 } }])
    expect(compareSnapshots(a, b)).toEqual([])
  })

  it('lists a translated field, not the bookkeeping of when each language changed', () => {
    const a = site([{ id: 1, title: 'Home', slug: 'home', languageEdits: { en: '1' } }])
    const b = site([{ id: 1, title: 'Welcome', slug: 'home', languageEdits: { en: '2' } }])
    expect(compareSnapshots(a, b)[0].fields.map((f) => f.field)).toEqual(['title'])
  })

  it('names added, changed and removed records with the fields that changed', () => {
    const before = site([
      { id: 1, title: 'Home', slug: 'home' },
      { id: 2, title: 'Old', slug: 'old' },
    ])
    const after = site([
      { id: 1, title: 'Welcome', slug: 'home' },
      { id: 3, title: 'New', slug: 'new' },
    ])
    const changes = compareSnapshots(before, after)
    expect(changes.map((c) => [c.kind, c.title])).toEqual([
      ['changed', 'Welcome'],
      ['added', 'New'],
      ['removed', 'Old'],
    ])
    expect(changes[0].fields).toEqual([{ field: 'title', before: 'Home', after: 'Welcome' }])
  })

  it('treats a first Preview as adding every record and setting', () => {
    const changes = compareSnapshots(null, site([{ id: 1, title: 'Home', slug: 'home' }]))
    expect(changes.map((c) => [c.area, c.kind])).toEqual([
      ['collection', 'added'],
      ['global', 'changed'],
    ])
  })

  it('reports global changes and never shows page password hashes', () => {
    const before = site([{ id: 1, title: 'Home', pagePassword: 'hash-a' }])
    const after = site([{ id: 1, title: 'Home', pagePassword: 'hash-b' }], {
      globals: { 'site-settings': { companyName: 'Acme Ltd' } },
    })
    const changes = compareSnapshots(before, after)
    const page = changes.find((c) => c.slug === 'pages')!
    expect(page.fields).toEqual([{ field: 'pagePassword', before: undefined, after: undefined }])
    expect(JSON.stringify(changes)).not.toContain('hash-')
    expect(changes.find((c) => c.area === 'global')?.fields[0]).toMatchObject({
      field: 'companyName',
      after: 'Acme Ltd',
    })
  })

  it('merges languages into one entry that names each changed language', () => {
    const fr = (title: string) => ({
      collections: { pages: [{ id: 1, title }] },
      globals: {},
    })
    const before = site([{ id: 1, title: 'Home' }], {
      translations: { fr: fr('Accueil') },
    })
    const after = site([{ id: 1, title: 'Home page' }], {
      translations: { fr: fr('Page d’accueil') },
    })
    const changes = compareSnapshots(before, after)
    expect(changes).toHaveLength(1)
    expect(changes[0].locales).toEqual(['en', 'fr'])
  })

  it('reports a reorder as a change of Position without its internal key', () => {
    const changes = compareSnapshots(
      site([{ id: 1, title: 'Home', _order: 'a0' }]),
      site([{ id: 1, title: 'Home', _order: 'a5' }]),
    )
    expect(changes[0].fields).toEqual([
      { field: '_order', label: 'Position', before: undefined, after: undefined },
    ])
  })

  it('shortens long values and leaves structured ones out', () => {
    const changes = compareSnapshots(
      site([{ id: 1, title: 'a'.repeat(300), layout: [{ type: 'Hero' }] }]),
      site([{ id: 1, title: 'b'.repeat(300), layout: [{ type: 'Text' }] }]),
    )
    const [layout, title] = changes[0].fields
    expect(layout).toEqual({ field: 'layout', before: undefined, after: undefined })
    expect(title.after).toHaveLength(158)
  })
})
