// Form definitions shared by the website, the composer and the submission route. No server-only
// imports: this module is bundled for the browser too.
import { englishText, type TextKey } from './interface-text/english'
import { fill } from './interface-text/fill'
export type PublicFormField = {
  name: string
  label: string
  type: 'text' | 'email' | 'tel' | 'textarea' | 'select' | 'checkbox' | 'number' | 'date' | 'url'
  required?: boolean | null
  width?: 'full' | 'half' | null
  placeholder?: string | null
  help?: string | null
  options?: { label: string; value: string }[] | null
}
// What the website needs to render and validate a form. Delivery settings are never included.
export type PublicForm = {
  id: number | 'contact'
  fields: PublicFormField[]
  submitLabel: string
  successMessage: string
  redirect?: string | null
}
// Interface phrases in the visitor's language (src/lib/interface-text); English by default.
type Say = (key: TextKey, values?: Record<string, string | number>) => string
const english: Say = (key, values) => fill(englishText[key].text, values)

// The Contact section's built-in form, in the visitor's language.
export const contactFormFor = (say: Say = english): PublicForm => ({
  id: 'contact',
  submitLabel: say('send'),
  successMessage: say('contactThanks'),
  fields: [
    { name: 'name', label: say('name'), type: 'text', required: true },
    { name: 'email', label: say('email'), type: 'email', required: true },
    { name: 'message', label: say('message'), type: 'textarea', required: true },
  ],
})
export const contactForm: PublicForm = contactFormFor()
export function publicForm(doc: Record<string, unknown>, say: Say = english): PublicForm {
  return {
    id: Number(doc.id),
    fields: ((doc.fields as PublicFormField[]) || []).map((f) => ({
      name: f.name,
      label: f.label,
      type: f.type,
      required: Boolean(f.required),
      width: f.width || 'full',
      placeholder: f.placeholder || '',
      help: f.help || '',
      options: (f.options || []).map((o) => ({ label: o.label, value: o.value })),
    })),
    submitLabel: String(doc.submitLabel || say('send')),
    successMessage: String(doc.successMessage || say('thanks')),
    redirect: (doc.redirect as string) || null,
  }
}

const limits: Record<PublicFormField['type'], number> = {
  text: 300,
  email: 320,
  tel: 40,
  textarea: 5000,
  select: 200,
  checkbox: 5,
  number: 40,
  date: 10,
  url: 2000,
}
// Validates raw input against the form definition; unknown keys are dropped.
export function validateSubmission(
  form: PublicForm,
  raw: Record<string, unknown>,
  say: Say = english,
) {
  const data: Record<string, string | boolean> = {}
  const errors: string[] = []
  for (const field of form.fields) {
    const value = raw[field.name]
    if (field.type === 'checkbox') {
      const checked = value === true || value === 'on' || value === 'true'
      if (field.required && !checked) errors.push(say('fieldRequired', { field: field.label }))
      data[field.name] = checked
      continue
    }
    const text = typeof value === 'string' ? value.trim() : ''
    if (!text) {
      if (field.required) errors.push(say('fieldRequired', { field: field.label }))
      continue
    }
    const field_ = { field: field.label }
    if (text.length > limits[field.type]) errors.push(say('fieldTooLong', field_))
    else if (field.type === 'email' && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(text))
      errors.push(say('fieldEmail', field_))
    else if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(text))
      errors.push(say('fieldNumber', field_))
    else if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(text))
      errors.push(say('fieldDate', field_))
    else if (field.type === 'url' && !/^https?:\/\/\S+$/.test(text))
      errors.push(say('fieldURL', field_))
    else if (field.type === 'select' && !(field.options || []).some((o) => o.value === text))
      errors.push(say('fieldOption', field_))
    else data[field.name] = text
  }
  return { data, errors }
}
