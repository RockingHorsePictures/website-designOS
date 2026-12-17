'use client'
import { TextareaField, TextField, useField } from '@payloadcms/ui'
import type { TextareaFieldClientComponent, TextFieldClientComponent } from 'payload'
import { lengthAdvice, searchLengths } from '../lib/search/snippet'
import { SuggestButton } from './Suggestions'

// The search title and description with a live character count and length advice
// (src/lib/search/snippet.ts); the preview below them shows the result.
function Count({ kind, path }: { kind: keyof typeof searchLengths; path: string }) {
  const { value } = useField<string>({ path })
  const advice = lengthAdvice(kind, value)
  return (
    <p className="dos-search-count" data-tone={advice.tone} aria-live="polite">
      {advice.label}
    </p>
  )
}

export const SearchTitleField: TextFieldClientComponent = (props) => (
  <div className="dos-search-length">
    <TextField {...props} />
    <Count kind="title" path={props.path} />
    <SuggestButton kind="title" />
  </div>
)

export const SearchDescriptionField: TextareaFieldClientComponent = (props) => (
  <div className="dos-search-length">
    <TextareaField {...props} />
    <Count kind="description" path={props.path} />
    <SuggestButton kind="description" />
  </div>
)
