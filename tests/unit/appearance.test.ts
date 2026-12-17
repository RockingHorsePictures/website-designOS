import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { appearanceClasses, appearanceLists, defaultAppearance } from '@/lib/appearance'
import { contrastChecks } from '@/design-system/contrast'
import { sectionSchemas } from '@/editor/registry/schema'
import { MotionWrap } from '@/components/sections'

// Appearance options every section has (src/lib/appearance.ts): lists in code, lenient storage.
describe('section appearance', () => {
  const lists = appearanceLists({})
  it('turns listed choices into classes and ignores the rest', () => {
    expect(
      appearanceClasses({ tone: 'contrast', spacing: 'spacious', show: 'small' }, lists),
    ).toEqual(['tone-contrast', 'spacing-spacious', 'show-small'])
    expect(appearanceClasses({ tone: 'default', spacing: 'default', show: 'all' }, lists)).toEqual(
      [],
    )
    // A tone the site no longer lists has no effect.
    expect(appearanceClasses({ tone: 'sunset' }, lists)).toEqual([])
    expect(appearanceClasses(undefined, lists)).toEqual([])
  })
  it("uses the site's own lists, always starting with the default", () => {
    const site = appearanceLists({
      tones: [
        { value: 'sunset', label: 'Sunset' },
        { value: 'Bad Name', label: 'Refused' },
      ],
    })
    expect(site.tones.map((t) => t.value)).toEqual(['default', 'sunset'])
    expect(site.spacing).toEqual(defaultAppearance.spacing)
    expect(appearanceClasses({ tone: 'sunset' }, site)).toEqual(['tone-sunset'])
  })
  it('stores any safe name, so a dropped option never invalidates a page', () => {
    const section = (appearance: unknown) =>
      sectionSchemas.Intro.safeParse({
        type: 'Intro',
        props: { id: 'a', heading: '', body: '', style: 'plain', appearance },
      }).success
    expect(section({ tone: 'sunset', spacing: 'compact', show: 'large' })).toBe(true)
    expect(section(undefined)).toBe(true)
    expect(section({ tone: 'Not safe' })).toBe(false)
    expect(section({ show: 'tv' })).toBe(false)
    expect(section({ colour: 'red' })).toBe(false)
  })
  it('wraps a section in its classes, and marks screen-limited sections in the composer', () => {
    const wrap = (editing: boolean) =>
      renderToStaticMarkup(
        MotionWrap({
          appearance: { tone: 'accent', show: 'small' },
          editing,
          children: 'x',
        }) as ReactElement,
      )
    expect(wrap(false)).toBe('<div class="section-anchor tone-accent show-small">x</div>')
    expect(wrap(true)).toContain('editing-show-small')
    expect(renderToStaticMarkup(MotionWrap({ children: 'x' }) as ReactElement)).toBe('x')
  })
  it('checks links on panels, which the panel tone uses', () => {
    expect(contrastChecks({}).find((c) => c.use === 'Links on panels')?.pass).toBe(true)
  })
})
