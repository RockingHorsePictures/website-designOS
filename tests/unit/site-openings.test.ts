import { describe, expect, it, vi } from 'vitest'

// A site's own opening section (docs/SECTIONS.md, "A site's own sections"): Welcome names the
// props holding its main heading, lead image and action, so it can open a page as Hero does.
vi.mock('../../src/site/sections/schemas', async () => {
  const { defineSectionSchema, short, mediaRef, linkRef, emptyMedia, emptyLink } =
    await import('../../src/editor/registry/define')
  return {
    siteSectionSchemas: [
      defineSectionSchema({
        type: 'Welcome',
        version: 1,
        label: 'Welcome',
        category: 'Layout',
        schema: { title: short, picture: mediaRef, go: linkRef },
        defaults: { title: '', picture: emptyMedia, go: emptyLink },
        opening: { heading: 'title', image: 'picture', action: 'go' },
      }),
    ],
  }
})

const { openingOf } = await import('../../src/editor/registry/schema')
const { checkSiteSection, defineSectionSchema, short } =
  await import('../../src/editor/registry/define')
const { auditContent } = await import('../../src/lib/quality')
const { leadImageId } = await import('../../src/lib/search/metadata')
const { strategyFindings } = await import('../../src/lib/strategy-check')

const welcome = (title: string, image: number | null = null, href = '') => ({
  type: 'Welcome',
  props: {
    id: 'w',
    title,
    picture: { image, alt: 'A courtyard', decorative: false },
    go: { label: href ? 'Get in touch' : '', href },
  },
})
const composition = (first: unknown) => ({
  root: { props: { pageHeader: 'hidden' } },
  content: [first],
})

describe('opening sections', () => {
  it('reads the heading, lead image and action a site section names', () => {
    expect(openingOf(welcome('Gardens to live in', 7, '/contact'))).toEqual({
      heading: 'Gardens to live in',
      image: 7,
      actionHref: '/contact',
    })
    expect(openingOf({ type: 'Hero', props: { heading: 'Hi', media: { image: 3 } } })).toEqual({
      heading: 'Hi',
      image: 3,
      actionHref: '',
    })
    expect(openingOf({ type: 'Intro', props: { heading: 'Hi' } })).toBeNull()
    expect(openingOf(undefined)).toBeNull()
  })

  it('gives the page its main heading when the header is hidden', () => {
    const page = (first: unknown) => ({
      title: 'Home',
      slug: 'home',
      summary: 'A page summary that is long enough to pass the description check here.',
      composition: composition(first),
    })
    const h1 = (first: unknown) => auditContent(page(first)).some((f) => /\(h1\)/.test(f.message))
    expect(h1(welcome('Gardens to live in'))).toBe(false)
    expect(h1(welcome('  '))).toBe(true)
    expect(h1({ type: 'Intro', props: { id: 'i', heading: 'Hi', body: '', style: 'plain' } })).toBe(
      true,
    )
  })

  it('leads the page with its image, and its action is the page’s call to action', () => {
    expect(leadImageId(composition(welcome('Hi', 9)) as never)).toBe(9)
    expect(leadImageId(composition(welcome('Hi')) as never)).toBeNull()
    const missing = (first: unknown) => {
      const found: string[] = []
      strategyFindings(
        { title: 'Home', composition: composition(first), seo: { intent: 'Book a visit' } },
        { audiences: '', prohibitedClaims: '', terminology: '', questions: '' } as never,
        (_severity: string, _field: string, message: string) => found.push(message),
      )
      return found.some((m) => /action/i.test(m))
    }
    expect(missing(welcome('Hi', null, '/contact'))).toBe(false)
    expect(missing(welcome('Hi'))).toBe(true)
  })

  it('must name props it has', () => {
    const define = (opening: { heading: string; image?: string }) =>
      checkSiteSection(
        defineSectionSchema({
          type: 'Opening',
          version: 1,
          label: 'Opening',
          category: 'Layout',
          schema: { title: short },
          defaults: { title: '' },
          opening,
        }),
        new Set(),
      )
    expect(() => define({ heading: 'title' })).not.toThrow()
    expect(() => define({ heading: 'headline' })).toThrow(/opening.heading names "headline"/)
    expect(() => define({ heading: 'title', image: 'photo' })).toThrow(/opening.image/)
  })
})
