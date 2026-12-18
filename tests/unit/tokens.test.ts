import { describe, expect, it } from 'vitest'
import {
  darkTokenDefaults,
  offersDark,
  schemeOf,
  themeCSS,
  tokenDefaults,
  tokenStyle,
} from '../../src/design-system/tokens'
import { checkScale, scaleDeclarations, scaleTokens } from '../../src/design-system/scale'
import { contrastChecks } from '../../src/design-system/contrast'

describe('design tokens', () => {
  it('writes the light colours and the scale, in the tokens layer', () => {
    const css = themeCSS({ canvas: '#112233', text: '#ffffff' })
    expect(css.startsWith('@layer designos.tokens,designos.base;@layer designos.tokens{')).toBe(
      true,
    )
    expect(css).toContain('--color-canvas:#112233')
    expect(css).toContain('--color-text:#ffffff')
    // A dark page background gets dark built-in controls.
    expect(css).toContain('color-scheme:dark')
    expect(css).toContain('--space-4:1rem')
    expect(css).toContain('--duration-slow:700ms')
    expect(css).not.toContain('prefers-color-scheme')
    // Anything that isn't a hex colour falls back to the default.
    expect(themeCSS({ canvas: 'red;}body{x' as never })).toContain(
      `--color-canvas:${tokenDefaults.canvas}`,
    )
  })

  it('adds dark colours for the device setting and the switch, when the site offers them', () => {
    const theme = { colorModes: 'light-dark', dark: { canvas: '#000000', text: 'nope' } }
    expect(offersDark(theme)).toBe(true)
    expect(offersDark({ colorModes: 'light' })).toBe(false)
    const css = themeCSS(theme)
    expect(css).toContain(
      '@media (prefers-color-scheme:dark){:root:not([data-color-mode=light]){--color-canvas:#000000',
    )
    expect(css).toContain(':root[data-color-mode=dark]{--color-canvas:#000000')
    expect(css).toContain(`--color-text:${darkTokenDefaults.text}`)
    expect(css.match(/;color-scheme:dark/g)).toHaveLength(2)
    expect(schemeOf('#ffffff')).toBe('light')
  })

  it('starts from colours every contrast check passes, light and dark', () => {
    expect(contrastChecks(tokenDefaults).filter((c) => !c.pass)).toEqual([])
    expect(contrastChecks({}, darkTokenDefaults).filter((c) => !c.pass)).toEqual([])
  })

  it('lets a site change or add scale steps, with safe names and values only', () => {
    expect(scaleTokens({ space: { '10': '8rem' }, radius: { md: '4px' } })).toMatchObject({
      space: { '4': '1rem', '10': '8rem' },
      radius: { md: '4px', lg: '12px' },
    })
    expect(scaleDeclarations({ text: { '5xl': 'clamp(3rem, 8vw, 6rem)' } })).toContain(
      '--text-5xl:clamp(3rem, 8vw, 6rem)',
    )
    expect(() => checkScale({ colour: { a: '1' } } as never)).toThrow(/not a token group/)
    expect(() => checkScale({ space: { Big: '1rem' } })).toThrow(/lower-case/)
    expect(() => checkScale({ space: { x: '1rem}body{color:red' } })).toThrow(/plain CSS/)
    expect(() => checkScale({ shadow: { x: '</style><script>' } })).toThrow(/plain CSS/)
  })

  it('gives the composer and share images the same tokens inline', () => {
    const style = tokenStyle({ accent: '#0055aa' }) as Record<string, string>
    expect(style['--color-accent']).toBe('#0055aa')
    expect(style['--radius-md']).toBe('6px')
    expect(style['--ease-standard']).toBe('cubic-bezier(0.2, 0, 0, 1)')
  })
})
