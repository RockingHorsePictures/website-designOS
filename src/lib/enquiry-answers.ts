import type { PublicForm } from './form-definitions'

// An enquiry's answers in a form people can read: each answer under the question that was asked,
// in the form's order, with choices shown by their labels and ticks as Yes or No.
//
// The questions are kept with each enquiry when it arrives (`questionsOf`), so later changes to
// the form do not change what an old enquiry shows. Older enquiries fall back to the form as it
// is now, then to the key itself.
export type Questions = {
  fields: { key: string; label: string; type?: string; choices?: Record<string, string> }[]
}
export type Answer = {
  key: string
  label: string
  text: string
  kind: 'text' | 'long' | 'email' | 'url' | 'tel' | 'empty'
}

export function questionsOf(form: Pick<PublicForm, 'fields'>): Questions {
  return {
    fields: form.fields.map((f) => ({
      key: f.name,
      label: f.label,
      type: f.type,
      ...(f.options?.length
        ? { choices: Object.fromEntries(f.options.map((o) => [o.value, o.label])) }
        : {}),
    })),
  }
}

const humanise = (key: string) => {
  const words = key.replace(/[_-]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key
}
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function readableAnswers(
  data: unknown,
  ...sources: (Questions | null | undefined)[]
): Answer[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return []
  const answers = data as Record<string, unknown>
  const known = new Map<string, Questions['fields'][number]>()
  const order: string[] = []
  for (const source of sources)
    for (const field of source?.fields ?? [])
      if (!known.has(field.key)) {
        known.set(field.key, field)
        order.push(field.key)
      }
  const keys = [
    ...order.filter((key) => key in answers),
    ...Object.keys(answers).filter((key) => !known.has(key)),
  ]
  return keys.map((key) => {
    const field = known.get(key)
    const value = answers[key]
    const label = field?.label || humanise(key)
    if (value === undefined || value === null || value === '')
      return { key, label, text: 'No answer', kind: 'empty' }
    if (typeof value === 'boolean' || field?.type === 'checkbox')
      return {
        key,
        label,
        text: value === true || value === 'on' || value === 'true' ? 'Yes' : 'No',
        kind: 'text',
      }
    if (typeof value === 'object') return { key, label, text: JSON.stringify(value), kind: 'text' }
    const text = String(value)
    if (field?.choices && text in field.choices)
      return { key, label, text: field.choices[text], kind: 'text' }
    if (field?.type === 'email' || (!field && emailPattern.test(text)))
      return { key, label, text, kind: emailPattern.test(text) ? 'email' : 'text' }
    if (field?.type === 'url' || /^https?:\/\/\S+$/i.test(text))
      return { key, label, text, kind: /^https?:\/\/\S+$/i.test(text) ? 'url' : 'text' }
    if (field?.type === 'tel') return { key, label, text, kind: 'tel' }
    if (field?.type === 'textarea' || text.includes('\n')) return { key, label, text, kind: 'long' }
    return { key, label, text, kind: 'text' }
  })
}
