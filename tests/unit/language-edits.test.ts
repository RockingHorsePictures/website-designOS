import { describe, expect, it } from 'vitest'
import { nextLanguageEdits, translatedKeys } from '../../src/cms/fields/language-edits'
import { isBehind } from '../../src/lib/locales'
import { Pages } from '../../src/cms/collections/Pages'
import { Blocks } from '../../src/cms/collections/Blocks'

const now = '2026-12-16T12:00:00.000Z'
const before = '2026-12-01T09:00:00.000Z'

describe('language edits', () => {
  it('finds the translated fields of Pages and Blocks', () => {
    const page = translatedKeys(Pages.fields as never)
    expect(page).toEqual(expect.arrayContaining(['title', 'composition']))
    expect(page).not.toContain('slug')
    expect(page).not.toContain('languageEdits')
    expect(translatedKeys(Blocks.fields as never)).toEqual(['composition'])
  })
  it('stamps only the language whose translated content changed', () => {
    const base = { keys: ['title', 'composition'], now }
    expect(
      nextLanguageEdits({
        ...base,
        previous: { en: before },
        locale: 'fr',
        data: { title: 'Bonjour', composition: { content: [] } },
        original: { title: 'Hello', composition: { content: [] } },
      }),
    ).toEqual({ en: before, fr: now })
    // Same content in a different key order, or only untranslated fields: no stamp.
    expect(
      nextLanguageEdits({
        ...base,
        previous: { en: before },
        locale: 'en',
        data: { slug: 'new', composition: { root: { props: {} }, content: [] } },
        original: { title: 'Hello', composition: { content: [], root: { props: {} } } },
      }),
    ).toEqual({ en: before })
    // A new record stamps its language.
    expect(
      nextLanguageEdits({
        ...base,
        previous: undefined,
        locale: 'en',
        data: {},
        original: undefined,
      }),
    ).toEqual({ en: now })
  })
  it('never takes values from the request: bad entries are dropped', () => {
    expect(
      nextLanguageEdits({
        keys: ['title'],
        now,
        previous: { en: before, xx: before, fr: 'soon', de: 3 },
        locale: 'all',
        data: { title: 'x' },
        original: { title: 'y' },
      }),
    ).toEqual({ en: before })
  })
  it('marks a translation behind the main language', () => {
    expect(isBehind({ en: now, fr: before }, 'fr')).toBe(true)
    expect(isBehind({ en: before, fr: now }, 'fr')).toBe(false)
    expect(isBehind({ en: now }, 'fr')).toBe(true)
    expect(isBehind({ fr: now }, 'fr')).toBe(false)
    expect(isBehind(null, 'fr')).toBe(false)
    expect(isBehind({ en: now }, 'en')).toBe(false)
  })
})
