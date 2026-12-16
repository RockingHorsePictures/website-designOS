import { describe, expect, it } from 'vitest'
import { compositionSchema } from '../../src/editor/registry/schema'
import { auditContent } from '../../src/lib/quality'
import { safeLink, toAnchor } from '../../src/lib/urls'

const intro = (id: string, anchor?: string, body = 'Text') => ({
  type: 'Intro',
  props: {
    id,
    heading: 'Heading',
    body,
    style: 'plain',
    ...(anchor === undefined ? {} : { anchor }),
  },
})
const cta = (href: string) => ({
  type: 'CallToAction',
  props: { id: 'cta', heading: 'Talk to us', body: 'Text', label: 'Meet the team', href },
})
const page = (content: unknown[]) => ({
  title: 'Anchors',
  slug: 'anchors',
  summary: 'A summary',
  composition: { root: { props: {} }, content },
})

describe('section anchors', () => {
  it('names anchors safely and accepts same-page links', () => {
    expect(toAnchor('Our Team & Partners')).toBe('our-team-partners')
    expect(toAnchor('  2024 Café  ')).toBe('cafe')
    expect(safeLink('#our-team')).toBe(true)
    expect(safeLink('/about#our-team')).toBe(true)
    for (const bad of ['#', '#Our Team', '#"><script>', '#1st']) expect(safeLink(bad)).toBe(false)
  })
  it('stores an anchor name on any section, empty for none', () => {
    const ok = { root: { props: {} }, content: [intro('a', 'our-team'), intro('b', '')] }
    expect(compositionSchema.safeParse(ok).success).toBe(true)
    const bad = { root: { props: {} }, content: [intro('a', 'Our Team')] }
    expect(compositionSchema.safeParse(bad).success).toBe(false)
  })
  it('flags duplicate anchor names and links to anchors that are not on the page', () => {
    const findings = auditContent(
      page([intro('a', 'team'), intro('b', 'team'), cta('#nowhere')]) as never,
    )
    expect(findings).toContainEqual(
      expect.objectContaining({
        level: 'blocker',
        message: '2 sections use the anchor name “team”. Give each a different name.',
      }),
    )
    expect(findings.some((f) => f.message.includes('goes to #nowhere'))).toBe(true)
    const fine = auditContent(page([intro('a', 'team'), cta('#team')]) as never)
    expect(fine.some((f) => /anchor/.test(f.message))).toBe(false)
  })
})
