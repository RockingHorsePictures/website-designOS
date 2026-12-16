import { describe, expect, it } from 'vitest'
import { questionsOf, readableAnswers } from '../../src/lib/enquiry-answers'
import { contactForm } from '../../src/lib/form-definitions'

const asked = questionsOf({
  fields: [
    { name: 'name', label: 'Your name', type: 'text' },
    {
      name: 'budget',
      label: 'Budget',
      type: 'select',
      options: [{ label: 'Under £5k', value: 'small' }],
    },
    { name: 'consent', label: 'I agree to be contacted', type: 'checkbox' },
    { name: 'site', label: 'Current website', type: 'url' },
    { name: 'message', label: 'Project details', type: 'textarea' },
  ],
})

describe('enquiry answers', () => {
  it('show each answer under its question, in the form’s order', () => {
    const answers = readableAnswers(
      {
        message: 'Line one\nLine two',
        consent: true,
        budget: 'small',
        name: 'Ada',
        site: '',
        extra_key: 'kept',
      },
      asked,
    )
    expect(answers.map((a) => [a.label, a.text, a.kind])).toEqual([
      ['Your name', 'Ada', 'text'],
      ['Budget', 'Under £5k', 'text'],
      ['I agree to be contacted', 'Yes', 'text'],
      ['Current website', 'No answer', 'empty'],
      ['Project details', 'Line one\nLine two', 'long'],
      ['Extra key', 'kept', 'text'],
    ])
  })
  it('prefer the questions kept with the enquiry over the form as it is now', () => {
    const now = { fields: [{ key: 'name', label: 'Full name' }] }
    expect(readableAnswers({ name: 'Ada' }, asked, now)[0].label).toBe('Your name')
    expect(readableAnswers({ name: 'Ada' }, null, now)[0].label).toBe('Full name')
  })
  it('link only well-formed addresses', () => {
    const contact = questionsOf(contactForm)
    expect(readableAnswers({ email: 'ada@example.com' }, contact)[0].kind).toBe('email')
    expect(readableAnswers({ email: 'not an address' }, contact)[0].kind).toBe('text')
    expect(readableAnswers({ site: 'javascript:alert(1)' }, asked)[0].kind).toBe('text')
    expect(readableAnswers({ site: 'https://example.com' }, asked)[0].kind).toBe('url')
  })
  it('cope with missing or odd data', () => {
    expect(readableAnswers(null)).toEqual([])
    expect(readableAnswers(['x'])).toEqual([])
  })
})
