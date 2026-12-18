import { describe, expect, it } from 'vitest'
import { logoSize } from '../../src/components/site/SiteFrame'

// The header's logo is given its final size up front, so the page doesn't shift when it loads.
describe('logoSize', () => {
  it('fits a wide logo within 240 × 64, keeping its proportions', () => {
    expect(logoSize({ width: 593, height: 140 })).toEqual({ width: 240, height: 57 })
  })
  it('fits a tall logo by its height', () => {
    expect(logoSize({ width: 300, height: 300 })).toEqual({ width: 64, height: 64 })
  })
  it('never enlarges a small logo', () => {
    expect(logoSize({ width: 120, height: 40 })).toEqual({ width: 120, height: 40 })
  })
  it('assumes 240 × 80 when the size is unknown', () => {
    expect(logoSize({ width: null, height: null })).toEqual({ width: 192, height: 64 })
  })
})
