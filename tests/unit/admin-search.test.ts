import { describe, expect, it } from 'vitest'
import { recordText, scoreRecord, searchTerms, snippet } from '../../src/lib/admin-search'
import { matchCommands, paletteCommands } from '../../src/editor/palette-commands'

describe('admin search', () => {
  it('reads content text, rich text and sections, not ids or approvals', () => {
    const text = recordText({
      id: 7,
      title: 'Brand films',
      protection: { title: { state: 'locked', by: 'ana@example.test' } },
      body: { root: { type: 'root', children: [{ children: [{ text: 'Shot on location' }] }] } },
      // A page composition has a root of its own; its text is in content.
      composition: {
        root: { props: {} },
        content: [{ type: 'Hero', props: { id: 'x1', heading: 'Stories that move' } }],
      },
      _order: 'a0',
      lastChecked: '2026-12-16T18:00:26.808Z',
      updatedAt: '2026-12-16',
    })
    expect(text).toContain('Brand films')
    expect(text).toContain('Shot on location')
    expect(text).toContain('Stories that move')
    expect(text).not.toContain('ana@example.test')
    expect(text).not.toContain('x1')
    expect(text).not.toContain('Hero')
    expect(text).not.toContain('a0')
    expect(text).not.toContain('2026-12-16T')
  })

  it('needs every word, ranks title matches first and ignores accents', () => {
    const terms = searchTerms('Café films')
    expect(scoreRecord(terms, 'Cafe films', '')).toBeGreaterThan(
      scoreRecord(terms, 'Menu', 'café films'),
    )
    expect(scoreRecord(terms, 'Menu', 'café only')).toBe(0)
  })

  it('shows the words around the first match', () => {
    const text = `${'Intro words. '.repeat(10)}Our documentary work for charities.`
    const piece = snippet(text, searchTerms('documentary'))
    expect(piece.startsWith('…')).toBe(true)
    expect(piece).toContain('documentary work')
  })
})

describe('palette commands', () => {
  const labels = (role: string) => paletteCommands({ role }).map((c) => c.label)
  it('offers each role only what it can use', () => {
    expect(labels('admin')).toEqual(
      expect.arrayContaining(['People', 'Audit log', 'Enquiries', 'New page']),
    )
    expect(labels('editor')).toContain('Enquiries')
    expect(labels('editor')).not.toContain('People')
    expect(labels('contributor')).toContain('New page')
    expect(labels('contributor')).not.toContain('Enquiries')
    expect(labels('reviewer')).not.toContain('New page')
    expect(labels('reviewer')).toContain('Pages')
  })

  it('matches labels and keywords, labels first', () => {
    const commands = paletteCommands({ role: 'editor' })
    expect(matchCommands(commands, 'pag')[0].label).toBe('Pages')
    expect(matchCommands(commands, 'menu').map((c) => c.label)).toContain('Navigation')
    expect(matchCommands(commands, 'zzz')).toEqual([])
  })
})
