import { describe, expect, it } from 'vitest'
import { block, wrap } from '../../src/editor/markdown-edit'
import { parseBlocks, parseInline } from '../../src/lib/markdown'

const at = (text: string, start: number, end = start) => ({ text, start, end })

describe('formatting toolbar edits', () => {
  it('wraps and unwraps the selection', () => {
    const bold = wrap(at('Make this bold', 10, 14), '**', 'bold text')
    expect(bold).toEqual({ text: 'Make this **bold**', start: 12, end: 16 })
    expect(wrap(bold, '**', 'bold text').text).toBe('Make this bold')
    expect(wrap(at('', 0), '*', 'italic text')).toEqual({
      text: '*italic text*',
      start: 1,
      end: 12,
    })
  })
  it('keeps spaces at the edges of the selection outside the marks, so they format', () => {
    // A double-clicked word often comes with the space after it.
    const italic = wrap(at('Make this word plain', 10, 15), '*', 'italic text')
    expect(italic).toEqual({ text: 'Make this *word* plain', start: 11, end: 15 })
    expect(parseInline(italic.text)[1]).toEqual({
      kind: 'em',
      children: [{ kind: 'text', text: 'word' }],
    })
    expect(wrap(italic, '*', 'italic text').text).toBe('Make this word plain')
  })
  it('turns lines into blocks the site renders, separated by blank lines', () => {
    const text = 'Intro paragraph\nFirst\nSecond\nClosing'
    const list = block(at(text, 17, 27), () => '- ', /^[-*]\s+/)
    expect(list.text).toBe('Intro paragraph\n\n- First\n- Second\n\nClosing')
    expect(parseBlocks(list.text).map((b) => b.kind)).toEqual(['p', 'ul', 'p'])
    const numbered = block(list, (i) => `${i + 1}. `, /^\d+[.)]\s+/)
    expect(numbered.text).toBe('Intro paragraph\n\n1. First\n2. Second\n\nClosing')
    const back = block(numbered, (i) => `${i + 1}. `, /^\d+[.)]\s+/)
    expect(back.text).toBe('Intro paragraph\n\nFirst\nSecond\n\nClosing')
    expect(block(at('Title', 2), () => '## ', /^#{2,3}\s+/).text).toBe('## Title')
  })
})
