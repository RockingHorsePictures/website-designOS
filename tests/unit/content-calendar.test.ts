import { describe, expect, it } from 'vitest'
import {
  dayKey,
  dayToDate,
  monthGrid,
  parseMonth,
  postDate,
  shiftMonth,
} from '../../src/lib/calendar-dates'

describe('content calendar dates', () => {
  it('reads a month, falling back to this month', () => {
    const today = new Date(2026, 11, 16)
    expect(parseMonth('2027-02', today)).toEqual({ year: 2027, month: 2 })
    expect(parseMonth('2027-13', today)).toEqual({ year: 2026, month: 12 })
    expect(parseMonth('nonsense', today)).toEqual({ year: 2026, month: 12 })
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
  it('lays a month out in whole weeks, Monday first', () => {
    const weeks = monthGrid('2026-12')
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    // 1 December 2026 is a Tuesday.
    expect(weeks[0][0]).toEqual({ day: '2026-11-30', inMonth: false })
    expect(weeks[0][1]).toEqual({ day: '2026-12-01', inMonth: true })
    expect(weeks.flat().filter((d) => d.inMonth)).toHaveLength(31)
    expect(weeks.at(-1)!.at(-1)!.day).toBe('2027-01-03')
    // February 2027 starts on a Monday and fills exactly four weeks.
    expect(monthGrid('2027-02')).toHaveLength(4)
  })
  it('places a post the way the blog dates it', () => {
    expect(
      postDate({ date: '2026-12-02T12:00:00.000Z', publishedAt: '2026-11-01T00:00:00Z' })?.from,
    ).toBe('date')
    expect(postDate({ publishedAt: '2026-11-01T09:00:00.000Z', createdAt: '2026-10-01' })).toEqual({
      at: '2026-11-01T09:00:00.000Z',
      from: 'published',
    })
    expect(postDate({ createdAt: '2026-10-01T09:00:00.000Z' })?.from).toBe('created')
    expect(postDate({})).toBeNull()
  })
  it('saves a chosen day as midday, so it stays that day', () => {
    expect(dayKey(new Date(dayToDate('2027-03-31')))).toBe('2027-03-31')
  })
})
