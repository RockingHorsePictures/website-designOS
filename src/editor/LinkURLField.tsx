'use client'
import { TextField, useField } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'
import { useState } from 'react'
import { LinkChooser } from './LinkPicker'

// A link's address in the admin (menus, social and legal links): type one, or choose a page,
// service, case study or post, or one of a page's sections. Saves the address, like the composer.
export const LinkURLField: TextFieldClientComponent = (props) => {
  const { setValue } = useField<string>({ path: props.path })
  const [open, setOpen] = useState(false)
  const readOnly = props.readOnly || props.field.admin?.readOnly
  return (
    <div className="dos-link-url">
      <TextField {...props} />
      {!readOnly && (
        <button type="button" className="dos-link-url__choose" onClick={() => setOpen(true)}>
          Choose a page…
        </button>
      )}
      {open && (
        <LinkChooser
          onClose={() => setOpen(false)}
          onChoose={(href) => {
            setValue(href)
            setOpen(false)
          }}
        />
      )}
    </div>
  )
}
