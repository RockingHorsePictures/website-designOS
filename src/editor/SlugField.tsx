'use client'
import { TextField, useDocumentInfo, useField, useFormFields } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'
import { useEffect, useRef } from 'react'
import { slugify } from '../lib/slugs'

// The web address of a new record follows its title until someone types their own (the server
// fills an empty one too: slugField in src/cms/fields/shared.ts). Existing records keep theirs, so
// renaming never breaks a link.
export const SlugField: TextFieldClientComponent = (props) => {
  const { id } = useDocumentInfo()
  // The field the address is made from: the title, or a person's name.
  const source = (props as { source?: string }).source ?? 'title'
  const title = useFormFields(([fields]) => fields[source]?.value)
  const { value, setValue } = useField<string>({ path: props.path })
  const made = useRef('')
  useEffect(() => {
    if (id) return
    const next = slugify(typeof title === 'string' ? title : '')
    if ((!value || value === made.current) && next !== value) setValue(next)
    made.current = next
  }, [id, title, value, setValue])
  return <TextField {...props} />
}
