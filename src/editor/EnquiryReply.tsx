'use client'
import { useField, useForm, useFormFields } from '@payloadcms/ui'
import { useState } from 'react'

// Replying to an enquiry: opens the person's email app with the visitor's address, a subject and
// their message quoted, then one click marks the enquiry as replied. Nothing is sent by the site.
export function EnquiryReply() {
  const email = useFormFields(([fields]) => fields.email?.value) as string | undefined
  const message = useFormFields(([fields]) => fields.message?.value) as string | undefined
  const { value: status, setValue } = useField<string>({ path: 'status' })
  const { submit } = useForm()
  const [saving, setSaving] = useState(false)
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  const quoted = (message || '')
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')
  const mailto = `mailto:${encodeURIComponent(email)}?${new URLSearchParams({
    subject: 'Re: your enquiry',
    body: quoted ? `\n\n${quoted}` : '',
  })
    .toString()
    .replace(/\+/g, '%20')}`
  return (
    <div className="dos-enquiry-reply">
      <a className="dos-button dos-button--primary" href={mailto}>
        Reply by email
      </a>
      {status !== 'replied' && (
        <button
          type="button"
          className="dos-button"
          disabled={saving}
          onClick={async () => {
            setSaving(true)
            setValue('replied')
            // The field's new value reaches the form state after this render; send it directly.
            await submit({ overrides: { status: 'replied' } })
            setSaving(false)
          }}
        >
          {saving ? 'Saving…' : 'Mark as replied'}
        </button>
      )}
    </div>
  )
}
