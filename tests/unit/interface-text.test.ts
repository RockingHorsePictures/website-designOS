import { describe, expect, it } from 'vitest'
import {
  builtinPhrases,
  builtinTranslations,
  englishText,
  fill,
  interfaceText,
  overrideProblem,
  slotsOf,
  textKeys,
  translator,
} from '../../src/lib/interface-text'
import { clientTextKeys } from '../../src/lib/interface-text/english'
import { localeCodes } from '../../src/lib/locales'
import { contactFormFor, validateSubmission } from '../../src/lib/form-definitions'
import { auditSite } from '../../src/lib/site-audit'

describe('interface text', () => {
  it('has every phrase in every supported language, with the same slots', () => {
    for (const code of localeCodes) {
      const phrases = builtinTranslations[code]
      expect(phrases, code).toBeTruthy()
      expect(Object.keys(phrases!).sort(), code).toEqual([...textKeys].sort())
      for (const key of textKeys) {
        const text = phrases![key]!
        expect(text.trim(), `${code}.${key}`).not.toBe('')
        expect(slotsOf(text), `${code}.${key}`).toEqual(slotsOf(englishText[key].text))
        expect(text, `${code}.${key}`).not.toMatch(/[<>]/)
        // A translation is never left in English by mistake (short shared words aside).
        if (code !== 'en' && englishText[key].text.length > 20)
          expect(text, `${code}.${key}`).not.toBe(englishText[key].text)
      }
    }
  })

  it('uses the site’s replacement, else the built-in translation, else English', () => {
    const fr = builtinTranslations.fr!
    const text = interfaceText('fr', {
      fr: { search: 'Chercher', home: '   ', pageOf: 'Page {page}', nope: 'x' },
      de: { blog: 'Neuigkeiten' },
    })
    expect(text.search).toBe('Chercher')
    // Blank, slot-changing and unknown replacements are ignored.
    expect(text.home).toBe(fr.home)
    expect(text.pageOf).toBe(fr.pageOf)
    // One language's replacement never shows in another.
    expect(text.blog).toBe(fr.blog)
    expect(interfaceText('xx').search).toBe('Search')
    expect(translator(text)('searchResults', { query: 'vélo', count: 3 })).toBe(
      fill(fr.searchResults!, { query: 'vélo', count: 3 }),
    )
    expect(builtinPhrases('fr', { fr: { search: 'Chercher' } })).toHaveLength(textKeys.length - 1)
  })

  it('checks a replacement before saving', () => {
    expect(overrideProblem('search', 'Chercher')).toBeNull()
    expect(overrideProblem('pageOf', 'Seite {page} von {pages}')).toBeNull()
    expect(overrideProblem('pageOf', 'Seite {page}')).toMatch(/\{page\} and \{pages\}/)
    expect(overrideProblem('search', 'Chercher {query}')).toMatch(/no \{…\} slots/)
    expect(overrideProblem('search', '<b>Chercher</b>')).toMatch(/< and >/)
    expect(overrideProblem('search', '')).toMatch(/built-in/)
    expect(overrideProblem('search', 'x'.repeat(301))).toMatch(/300/)
    expect(overrideProblem('nope', 'x')).toBe('Unknown phrase.')
  })

  it('sends the browser only the phrases its components use', () => {
    expect(clientTextKeys).toEqual(
      expect.arrayContaining(['send', 'acceptAll', 'playVideo', 'errorHeading', 'tryAgain']),
    )
    expect(clientTextKeys).not.toContain('pageNotFoundMessage')
    expect(clientTextKeys.length).toBeLessThan(textKeys.length / 1.5)
  })

  it('asks for a fluent review of built-in phrases in each extra language, once', () => {
    const findings = (interfaceText?: unknown) =>
      auditSite({
        documents: { pages: [], services: [], 'case-studies': [], posts: [] },
        navigation: {},
        settings: { companyName: 'Acme', languages: ['fr', 'de'], interfaceText },
        searchProfile: { allowSearchCrawlers: true },
        media: [],
        redirects: [],
      }).findings.filter((f) => f.target === 'Interface text')
    const all = findings()
    expect(all.map((f) => f.message)).toEqual([
      expect.stringMatching(new RegExp(`^${textKeys.length} interface phrases in Français`)),
      expect.stringMatching(/in Deutsch/),
    ])
    expect(all[0]).toMatchObject({ level: 'recommendation', admin: '/admin/globals/site-settings' })
    // A replaced phrase no longer counts; a reviewed language is no longer listed.
    expect(findings({ fr: { search: 'Chercher' } })[0].message).toMatch(
      new RegExp(`^${textKeys.length - 1} `),
    )
    expect(findings({ _reviewed: ['fr'] }).map((f) => f.message)).toEqual([
      expect.stringMatching(/in Deutsch/),
    ])
    expect(interfaceText('fr', { _reviewed: ['fr'] }).search).toBe(builtinTranslations.fr!.search)
  })

  it('validates forms in the visitor’s language', () => {
    const say = translator(interfaceText('de'))
    const form = contactFormFor(say)
    expect(form.fields.map((f) => f.label)).toEqual([say('name'), say('email'), say('message')])
    const { errors } = validateSubmission(
      form,
      { name: '', email: 'not-an-email', message: 'x' },
      say,
    )
    expect(errors).toEqual([
      say('fieldRequired', { field: say('name') }),
      say('fieldEmail', { field: say('email') }),
    ])
    expect(errors.join(' ')).not.toMatch(/required|must be/)
  })
})
