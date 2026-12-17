import { describe, expect, it } from 'vitest'
import { markdownLinks, parseInline, plainText } from '../../src/lib/markdown'

const text = (t: string) => ({ kind: 'text', text: t })

describe('inline formatting', () => {
  it('formats bold, italic and links, nested', () => {
    expect(parseInline('a **b** *c* _d_')).toEqual([
      text('a '),
      { kind: 'strong', children: [text('b')] },
      text(' '),
      { kind: 'em', children: [text('c')] },
      text(' '),
      { kind: 'em', children: [text('d')] },
    ])
    expect(parseInline('[**Bold** label](/x "A title")')).toEqual([
      {
        kind: 'link',
        href: '/x',
        children: [{ kind: 'strong', children: [text('Bold')] }, text(' label')],
      },
    ])
    expect(parseInline('*see [here](/y)*')).toEqual([
      {
        kind: 'em',
        children: [text('see '), { kind: 'link', href: '/y', children: [text('here')] }],
      },
    ])
  })

  it('leaves marks that are not formatting alone', () => {
    for (const plain of [
      'snake_case_name',
      'https://example.com/a_b_c',
      '2 * 3 * 4',
      'file_name_v2.pdf',
      '** not bold **',
      '_ not italic _',
    ])
      expect(parseInline(plain)).toEqual([text(plain)])
    expect(parseInline('\\*kept\\* and \\_this\\_')).toEqual([text('*kept* and _this_')])
  })

  it('reads link addresses with brackets', () => {
    expect(parseInline('[Foo](https://en.wikipedia.org/wiki/Foo_(bar)).')).toEqual([
      { kind: 'link', href: 'https://en.wikipedia.org/wiki/Foo_(bar)', children: [text('Foo')] },
      text('.'),
    ])
    // An unbalanced bracket ends the address, as before.
    expect(parseInline('([a](/b))')).toEqual([
      text('('),
      { kind: 'link', href: '/b', children: [text('a')] },
      text(')'),
    ])
  })

  it('keeps line breaks and gives plain text and links for audits', () => {
    expect(parseInline('one\ntwo')).toEqual([text('one'), { kind: 'break' }, text('two')])
    expect(plainText('**A** [b](/c) _d_\n\n- x\n- *y*')).toBe('A b d\n\nx; y')
    expect(markdownLinks('[a _b_](/one), [c](/two_(x))\n\n- [d](/three)')).toEqual([
      { label: 'a b', href: '/one' },
      { label: 'c', href: '/two_(x)' },
      { label: 'd', href: '/three' },
    ])
  })
})
