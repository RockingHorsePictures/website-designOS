'use client'
import { useField, useLocale } from '@payloadcms/ui'
import type { JSONFieldClientComponent } from 'payload'
import { useState } from 'react'
import {
  builtinTranslations,
  englishText,
  interfaceTextGroups,
  overrideProblem,
  ownPhrases,
  reviewedLanguages,
  textKeys,
  type InterfaceTextOverrides,
  type TextKey,
} from '../lib/interface-text'
import { supportedLocales, type LocaleCode } from '../lib/locales'

// Site Settings → Interface text: the fixed phrases visitors see, per language. Each shows the
// English and Design OS's built-in translation; type to replace it on this site, clear the box to
// go back to the built-in one. Stored as { <language>: { <phrase>: text }, _reviewed: [languages] }.
export const InterfaceTextField: JSONFieldClientComponent = ({ path, readOnly }) => {
  const { value, setValue, disabled } = useField<InterfaceTextOverrides | null>({ path })
  const editing = useLocale()?.code as LocaleCode | undefined
  const [language, setLanguage] = useState<LocaleCode>(
    supportedLocales.some((l) => l.code === editing) ? editing! : 'en',
  )
  const own = ownPhrases(value, language) as Partial<Record<TextKey, string>>
  const builtin = builtinTranslations[language] || {}
  const locked = disabled || readOnly
  const change = (key: TextKey, text: string) => {
    const next = { ...own, [key]: text }
    if (!text) delete next[key]
    const all = { ...(value || {}), [language]: next }
    if (!Object.keys(next).length) delete all[language]
    setValue(all)
  }
  const replaced = textKeys.filter((key) => own[key]).length
  const reviewed = reviewedLanguages(value)
  const setReviewed = (on: boolean) => {
    const next = { ...(value || {}) }
    const list = reviewed.filter((code) => code !== language)
    next._reviewed = on ? [...list, language] : list
    if (!next._reviewed.length) delete next._reviewed
    setValue(next)
  }
  return (
    <div className="dos-interface-text">
      <p className="field-description">
        Buttons, labels and messages that are the same on every page. Design OS includes them in
        every language; replace any that should read differently on this site.
      </p>
      <label className="dos-interface-text__language">
        Language{' '}
        <select value={language} onChange={(e) => setLanguage(e.target.value as LocaleCode)}>
          {supportedLocales.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <p role="status">
        {replaced
          ? `${replaced} of ${textKeys.length} phrases replaced on this site.`
          : 'All phrases use the built-in text.'}
      </p>
      {language !== 'en' && (
        <label className="dos-interface-text__reviewed">
          <input
            type="checkbox"
            checked={reviewed.includes(language)}
            disabled={locked}
            onChange={(e) => setReviewed(e.target.checked)}
          />{' '}
          A fluent speaker has reviewed these phrases for this site
        </label>
      )}
      {(Object.keys(interfaceTextGroups) as (keyof typeof interfaceTextGroups)[]).map((group) => (
        <fieldset key={group} className="dos-interface-text__group">
          <legend>{interfaceTextGroups[group]}</legend>
          {textKeys
            .filter((key) => englishText[key].group === group)
            .map((key) => {
              const current = own[key] ?? ''
              const problem = current ? overrideProblem(key, current) : null
              const id = `interface-text-${key}`
              const note = (englishText[key] as { note?: string }).note
              return (
                <div key={key} className="dos-interface-text__row">
                  <label htmlFor={id}>
                    {englishText[key].text}
                    {note && <small> · {note}</small>}
                  </label>
                  <input
                    id={id}
                    lang={language}
                    dir={['ar', 'he'].includes(language) ? 'rtl' : undefined}
                    value={current}
                    placeholder={builtin[key] || englishText[key].text}
                    readOnly={locked}
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={problem ? `${id}-problem` : undefined}
                    onChange={(e) => change(key, e.target.value)}
                  />
                  {problem && (
                    <small id={`${id}-problem`} className="dos-interface-text__problem">
                      {problem}
                    </small>
                  )}
                </div>
              )
            })}
        </fieldset>
      ))}
    </div>
  )
}
