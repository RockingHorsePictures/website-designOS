import { describe, expect, it } from 'vitest'
import { APIError, ValidationError } from 'payload'
import { issuesOf, withIssues } from '../../src/lib/ai-live/errors'
import { checkUpload } from '../../src/lib/ai-live/upload'
import { compositionReferences } from '../../src/editor/registry/schema'

describe('AI connection errors', () => {
  it('lists each invalid field with its path', () => {
    const error = new ValidationError({
      collection: 'pages',
      errors: [
        { path: 'title', message: 'This field is required.' },
        { path: 'composition', message: 'Hero › Heading: Required' },
      ],
    })
    expect(issuesOf(error)).toEqual([
      { path: 'title', message: 'This field is required.' },
      { path: 'composition', message: 'Hero › Heading: Required' },
    ])
    expect(withIssues('Invalid.', issuesOf(error))).toBe(
      'Invalid. (title: This field is required.; composition: Hero › Heading: Required)',
    )
  })

  it('keeps the message alone when there are no details, and caps a long list', () => {
    expect(issuesOf(new APIError('Nope.', 400))).toEqual([])
    expect(issuesOf(null)).toEqual([])
    expect(withIssues('Nope.', [])).toBe('Nope.')
    const many = Array.from({ length: 25 }, (_, i) => ({ path: `f${i}`, message: 'Bad.' }))
    const text = withIssues('Invalid.', many)
    expect(text).toContain('f19: Bad.')
    expect(text).not.toContain('f20: Bad.')
    expect(text).toMatch(/and 5 more\)$/)
  })
})

describe('AI uploads', () => {
  it('refuses SVG clearly, whatever it is called', () => {
    for (const file of [
      { name: 'logo.svg', mimetype: 'image/svg+xml' },
      { name: 'logo.SVG', mimetype: 'application/octet-stream' },
      { name: 'logo.png', mimetype: 'image/svg+xml' },
    ])
      expect(() => checkUpload(file)).toThrow(/SVG images are not accepted/)
  })

  it('accepts the media library’s image types only', () => {
    expect(() => checkUpload({ name: 'a.jpg', mimetype: 'image/jpeg' })).not.toThrow()
    expect(() => checkUpload({ name: 'a.JPEG', mimetype: 'image/jpeg' })).not.toThrow()
    expect(() => checkUpload({ name: 'a.webp', mimetype: 'image/webp' })).not.toThrow()
    expect(() => checkUpload({ name: 'a.gif', mimetype: 'image/gif' })).toThrow(/JPEG, PNG/)
    expect(() => checkUpload({ name: 'a.png', mimetype: 'image/jpeg' })).toThrow(/JPEG, PNG/)
    expect(() => checkUpload({ name: 'a', mimetype: 'image/png' })).toThrow(/JPEG, PNG/)
  })
})

describe('composition references', () => {
  it('finds every record a composition points to, nested sections included', () => {
    const image = (id: number | null, phone: number | null = null) => ({
      image: id,
      phoneImage: phone,
      decorative: false,
    })
    const composition = {
      root: { props: {} },
      content: [
        { type: 'Hero', props: { id: 'h', media: image(4, 7) } },
        { type: 'Services', props: { id: 's', serviceIds: [9, 2, 9] } },
        {
          type: 'Columns',
          props: {
            id: 'c',
            first: [
              { type: 'Stats', props: { id: 'st', items: [{ factId: 5 }, { factId: null }] } },
            ],
            second: [{ type: 'GlobalBlock', props: { id: 'g', blockId: 3 } }],
          },
        },
        { type: 'Form', props: { id: 'f', formId: 8 } },
        { type: 'Logos', props: { id: 'l', clientIds: ['x', 0, 1.5, 6] } },
      ],
    }
    expect(compositionReferences(composition)).toEqual({
      media: [4, 7],
      services: [2, 9],
      'approved-facts': [5],
      blocks: [3],
      forms: [8],
      clients: [6],
    })
  })

  it('is empty for nothing or something that is not a composition', () => {
    expect(compositionReferences({ root: { props: {} }, content: [] })).toEqual({})
    expect(compositionReferences(null)).toEqual({})
    expect(compositionReferences({ content: 'nope' })).toEqual({})
  })
})
