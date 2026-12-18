import { describe, expect, it } from 'vitest'
import { describeSchedule, scheduleEdges, scheduleState, shownAt } from '../../src/lib/schedule'
import { compositionSchema, shownSections, type AnySection } from '../../src/editor/registry/schema'
import { compositionText } from '../../src/lib/site-search'

const now = Date.parse('2027-03-01T12:00:00Z')
const hour = 3_600_000
const iso = (offset: number) => new Date(now + offset).toISOString()
const text = (id: string, schedule?: { from?: string; until?: string }) =>
  ({
    type: 'Text',
    props: { id, heading: id, body: `Body of ${id}`, width: 'narrow', schedule },
  }) as unknown as AnySection

describe('scheduled sections', () => {
  it('knows whether a section is before, in or after its window', () => {
    expect(scheduleState(undefined, now)).toBe('showing')
    expect(scheduleState({ from: '', until: '' }, now)).toBe('showing')
    expect(scheduleState({ from: iso(hour) }, now)).toBe('before')
    expect(scheduleState({ from: iso(-hour) }, now)).toBe('showing')
    expect(scheduleState({ until: iso(hour) }, now)).toBe('showing')
    expect(scheduleState({ until: iso(0) }, now)).toBe('after')
    expect(scheduleState({ from: iso(-2 * hour), until: iso(-hour) }, now)).toBe('after')
    expect(shownAt(text('a', { from: iso(hour) }), now)).toBe(false)
    expect(shownAt({ type: 'Text' }, now)).toBe(true)
  })
  it('leaves out sections outside their window, inside containers too', () => {
    const columns = {
      type: 'Columns',
      props: {
        id: 'cols',
        layout: '1-1',
        align: 'start',
        first: [text('inside-later', { from: iso(hour) }), text('inside-now')],
        second: [],
        third: [],
      },
    } as unknown as AnySection
    const content = [text('always'), text('later', { from: iso(hour) }), columns]
    const shown = shownSections(content, now)
    expect(shown.map((s) => s.props.id)).toEqual(['always', 'cols'])
    const first = (shown[1].props as unknown as { first: AnySection[] }).first
    expect(first.map((s) => s.props.id)).toEqual(['inside-now'])
    // The stored page is unchanged.
    expect((columns.props as unknown as { first: unknown[] }).first).toHaveLength(2)
  })
  it('finds every future start and end in a release, soonest first, within a year', () => {
    const release = {
      pages: [
        { composition: { content: [text('a', { from: iso(2 * hour), until: iso(5 * hour) })] } },
        { composition: { content: [text('b', { from: iso(-hour), until: iso(hour) })] } },
        { composition: { content: [text('c', { from: iso(400 * 24 * hour) })] } },
      ],
    }
    expect(scheduleEdges(release, now)).toEqual([now + hour, now + 2 * hour, now + 5 * hour])
    expect(scheduleEdges(release, now, 1)).toEqual([now + hour])
  })
  it('stores exact moments, and refuses a window that ends before it starts', () => {
    const page = (schedule: unknown) =>
      compositionSchema.safeParse({
        root: { props: {} },
        content: [
          { type: 'Text', props: { id: 't', heading: 'H', body: 'B', width: 'narrow', schedule } },
        ],
      }).success
    expect(page({ from: iso(0), until: iso(hour) })).toBe(true)
    expect(page({ from: '', until: '' })).toBe(true)
    expect(page({ from: '2027-03-01T13:00:00+01:00' })).toBe(true)
    expect(page({ from: iso(hour), until: iso(0) })).toBe(false)
    expect(page({ from: 'next tuesday' })).toBe(false)
    expect(page({ from: iso(0), extra: 1 })).toBe(false)
  })
  it("keeps a hidden section's words out of search", () => {
    const words = compositionText(
      { content: [text('now'), text('later', { from: iso(hour) })] },
      now,
    )
    expect(words).toContain('Body of now')
    expect(words).not.toContain('Body of later')
    expect(words).not.toContain('2027')
  })
  it('describes a schedule for the composer', () => {
    expect(describeSchedule({}, now)).toBe('')
    expect(describeSchedule({ from: iso(hour) }, now)).toMatch(/^Not shown yet: shown from /)
    expect(describeSchedule({ until: iso(-hour) }, now)).toMatch(
      /^No longer shown: was shown until /,
    )
    expect(describeSchedule({ until: iso(hour) }, now)).toMatch(/^Shown until /)
  })
})

describe('content checks', () => {
  it('recommend removing a section whose schedule has ended', async () => {
    const { auditContent } = await import('../../src/lib/quality')
    const findings = auditContent({
      title: 'Page',
      slug: 'page',
      summary: 'A page with an ended section.',
      composition: {
        root: { props: {} },
        content: [text('ended', { until: new Date(Date.now() - 3_600_000).toISOString() })],
      },
    } as never)
    expect(findings.map((f) => f.message)).toContainEqual(
      expect.stringMatching(/stopped showing when its schedule ended/),
    )
  })
})
