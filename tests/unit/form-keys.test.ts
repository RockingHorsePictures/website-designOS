import { describe, expect, it } from 'vitest'
import { duplicateKey, fillFormKeys, keyFromLabel, keyPattern } from '../../src/lib/form-keys'

describe('form keys', () => {
  it('are made from labels', () => {
    expect(keyFromLabel('Company size')).toBe('company_size')
    expect(keyFromLabel('  Café — opening hours? ')).toBe('cafe_opening_hours')
    expect(keyFromLabel('2025 budget')).toBe('field_2025_budget')
    expect(keyFromLabel('!!!')).toBe('field')
    expect(keyFromLabel('1–10 people', new Set(), true)).toBe('1_10_people')
    expect(keyFromLabel('Email', new Set(['email', 'email_2']))).toBe('email_3')
    for (const label of ['A'.repeat(80), 'Ünïcödé', '1', 'x y z'])
      expect(keyFromLabel(label)).toMatch(keyPattern)
  })
  it('fill empty keys and choice values, keeping keys already set', () => {
    const fields = [
      { id: 'a', label: 'Your name', name: '' },
      { id: 'b', label: 'Email', name: 'email' },
      { id: 'c', label: 'Email', name: null },
      { id: 'd', label: 'Renamed label', name: undefined },
      {
        id: 'e',
        label: 'Budget',
        name: 'budget',
        options: [{ label: 'Under £5k' }, { label: '£5k+', value: 'big' }],
      },
    ]
    fillFormKeys(fields, [{ id: 'd', label: 'Old label', name: 'old_key' }])
    expect(fields.map((f) => f.name)).toEqual([
      'your_name',
      'email',
      'email_2',
      'old_key',
      'budget',
    ])
    expect(fields[4].options!.map((o) => o.value)).toEqual(['under_5k', 'big'])
  })
  it('find a key used twice', () => {
    expect(duplicateKey([{ name: 'a' }, { name: '' }, { name: 'b' }])).toBeNull()
    expect(duplicateKey([{ name: 'a' }, { name: 'a' }])).toBe('a')
  })
})
