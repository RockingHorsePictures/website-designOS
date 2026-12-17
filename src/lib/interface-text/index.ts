// Interface text: the fixed phrases visitors see (src/lib/interface-text/english.ts), in the page's
// language. Each site may replace any phrase per language (Site Settings → Interface text, stored
// as `interfaceText`: { <language>: { <phrase key>: text } }); otherwise Design OS's built-in
// translation is used, and English where a language has none.
import type { LocaleCode } from '../locales'
import { englishText, type TextKey } from './english'
import { fill } from './fill'
import fr from './translations/fr.json'
import de from './translations/de.json'
import es from './translations/es.json'
import it from './translations/it.json'
import pt from './translations/pt.json'
import nl from './translations/nl.json'
import sv from './translations/sv.json'
import da from './translations/da.json'
import nb from './translations/nb.json'
import fi from './translations/fi.json'
import pl from './translations/pl.json'
import cs from './translations/cs.json'
import el from './translations/el.json'
import tr from './translations/tr.json'
import ru from './translations/ru.json'
import uk from './translations/uk.json'
import ar from './translations/ar.json'
import he from './translations/he.json'
import hi from './translations/hi.json'
import ja from './translations/ja.json'
import ko from './translations/ko.json'
import zh from './translations/zh.json'
import id_ from './translations/id.json'
import ga from './translations/ga.json'
import cy from './translations/cy.json'

export { englishText, interfaceTextGroups, type TextKey } from './english'
export { fill, type Translate } from './fill'
import type { Translate } from './fill'
export const textKeys = Object.keys(englishText) as TextKey[]
const english = Object.fromEntries(textKeys.map((key) => [key, englishText[key].text])) as Record<
  TextKey,
  string
>
export const builtinTranslations: Partial<Record<LocaleCode, Partial<Record<TextKey, string>>>> = {
  en: english,
  fr,
  de,
  es,
  it,
  pt,
  nl,
  sv,
  da,
  nb,
  fi,
  pl,
  cs,
  el,
  tr,
  ru,
  uk,
  ar,
  he,
  hi,
  ja,
  ko,
  zh,
  id: id_,
  ga,
  cy,
}
// `_reviewed`: languages whose built-in phrases a fluent speaker has checked for this site.
export type InterfaceTextOverrides = {
  [language: string]: Partial<Record<string, unknown>> | string[] | undefined
  _reviewed?: string[]
}
export const reviewedLanguages = (overrides?: InterfaceTextOverrides | null): string[] =>
  Array.isArray(overrides?._reviewed) ? overrides._reviewed : []
// The site's replacements in one language.
export function ownPhrases(
  overrides: InterfaceTextOverrides | null | undefined,
  locale: string,
): Partial<Record<string, unknown>> {
  const own = overrides && typeof overrides === 'object' ? overrides[locale] : null
  return own && typeof own === 'object' && !Array.isArray(own) ? own : {}
}

// The `{name}` slots in a phrase. A replacement must keep the same ones.
export const slotsOf = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
const sameSlots = (a: string, b: string) => slotsOf(a).join() === slotsOf(b).join()

// Why a replacement phrase can't be used, or null when it can.
export function overrideProblem(key: string, value: unknown): string | null {
  if (!(key in englishText)) return 'Unknown phrase.'
  if (typeof value !== 'string' || !value.trim())
    return 'Enter the text, or clear it to use the built-in one.'
  if (value.length > 300) return 'Keep it under 300 characters.'
  if (/[<>]/.test(value)) return 'Leave out < and >.'
  if (!sameSlots(value, englishText[key as TextKey].text))
    return `Keep ${
      slotsOf(englishText[key as TextKey].text)
        .map((s) => `{${s}}`)
        .join(' and ') || 'no {…} slots'
    }.`
  return null
}

// Every phrase in one language: the site's replacement, else the built-in translation, else English.
export function interfaceText(
  locale: string,
  overrides?: InterfaceTextOverrides | null,
): Record<TextKey, string> {
  const builtin = builtinTranslations[locale as LocaleCode] || {}
  const own = ownPhrases(overrides, locale)
  return Object.fromEntries(
    textKeys.map((key) => {
      const value = own[key]
      return [
        key,
        overrideProblem(key, value) === null ? (value as string) : builtin[key] || english[key],
      ]
    }),
  ) as Record<TextKey, string>
}

export const translator =
  (text: Record<TextKey, string>): Translate =>
  (key, values) =>
    fill(text[key] ?? english[key], values)

// Phrases a language still shows in Design OS's built-in version (for review in the audit).
export function builtinPhrases(locale: string, overrides?: InterfaceTextOverrides | null) {
  const own = ownPhrases(overrides, locale)
  return textKeys.filter((key) => overrideProblem(key, own[key]) !== null)
}
