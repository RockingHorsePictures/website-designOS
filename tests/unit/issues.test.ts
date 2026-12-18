import { describe, expect, it } from 'vitest'
import { describeIssue, describeIssues, labelsFrom } from '../../src/editor/registry/issues'
import { compositionSchema } from '../../src/editor/registry/schema'

const video = (props: Record<string, unknown>) => ({
  type: 'Video',
  props: {
    id: 'v',
    heading: 'Our showreel',
    provider: 'vimeo',
    videoId: '',
    title: '',
    description: '',
    transcript: '',
    uploadDate: '',
    poster: { image: null, alt: '', decorative: false },
    ...props,
  },
})
const issuesOf = (composition: unknown) => {
  const result = compositionSchema.safeParse(composition)
  if (result.success) throw new Error('expected issues')
  return result.error.issues
}

describe('validation messages', () => {
  it('names the section and the field', () => {
    const composition = { root: { props: {} }, content: [video({ uploadDate: 'last May' })] }
    const [issue] = issuesOf(composition)
    expect(describeIssue(issue, composition)).toBe(
      'Video section “Our showreel” › Upload date: Use YYYY-MM-DD.',
    )
    const labels = labelsFrom({ Video: { fields: { uploadDate: { label: 'Date published' } } } })
    expect(describeIssue(issue, composition, labels)).toBe(
      'Video section “Our showreel” › Date published: Use YYYY-MM-DD.',
    )
  })
  it('finds sections inside Columns and numbers list items from 1', () => {
    const composition = {
      root: { props: {} },
      content: [
        {
          type: 'Columns',
          props: {
            id: 'cols',
            layout: '1-1',
            align: 'start',
            first: [],
            second: [video({ id: 'inner', heading: 'Inside', uploadDate: 'soon' })],
            third: [],
          },
        },
      ],
    }
    expect(describeIssue(issuesOf(composition)[0], composition)).toBe(
      'Video section “Inside” › Upload date: Use YYYY-MM-DD.',
    )
    const labels = labelsFrom({
      FAQ: {
        fields: { items: { label: 'Questions', arrayFields: { answer: { label: 'Answer' } } } },
      },
    })
    expect(
      describeIssue(
        { path: ['content', 0, 'props', 'items', 1, 'answer'], message: 'Too long.' },
        { content: [{ type: 'FAQ', props: { heading: 'Help' } }] },
        labels,
      ),
    ).toBe('Questions and answers section “Help” › Questions › 2 › Answer: Too long.')
  })
  it('counts further problems', () => {
    const composition = {
      root: { props: {} },
      content: [video({ uploadDate: 'x' }), video({ id: 'b', uploadDate: 'y' })],
    }
    expect(describeIssues(issuesOf(composition), composition)).toMatch(/\(and 1 more\)$/)
  })
})
