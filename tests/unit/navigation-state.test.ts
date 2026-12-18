import { describe, expect, it } from 'vitest'
import { itemActive, linkState, type MenuItem } from '../../src/lib/navigation'

describe('where the visitor is in the menu', () => {
  it('marks the page itself, and pages above it', () => {
    expect(linkState('/services', '/services')).toBe('page')
    expect(linkState('/services/', '/services')).toBe('page')
    expect(linkState('/services?x=1#a', '/services')).toBe('page')
    expect(linkState('/services', '/services/branding')).toBe('section')
    expect(linkState('/serv', '/services')).toBeNull()
    expect(linkState('/', '/services')).toBeNull()
    expect(linkState('/', '/')).toBe('page')
    expect(linkState('https://example.com/services', '/services')).toBeNull()
    expect(linkState('//example.com/services', '/services')).toBeNull()
    expect(linkState(null, '/')).toBeNull()
  })
  it('marks a top-level item when anything in its menu leads here', () => {
    const item = (over: Partial<MenuItem>) => ({ id: 'a', label: 'A', ...over }) as MenuItem
    expect(itemActive(item({ url: '/about' }), '/about/team')).toBe(true)
    const dropdown = item({ menu: 'dropdown', links: [{ id: 'l', label: 'Team', url: '/team' }] })
    expect(itemActive(dropdown, '/team')).toBe(true)
    expect(itemActive(dropdown, '/blog')).toBe(false)
    const mega = item({
      menu: 'mega',
      columns: [{ id: 'c', title: 'Work', links: [{ id: 'l', label: 'Film', url: '/work/film' }] }],
    })
    expect(itemActive(mega, '/work/film/one')).toBe(true)
    // Links kept from an earlier choice of menu are not shown, so they don't count.
    expect(itemActive({ ...mega, menu: 'none' } as MenuItem, '/work/film')).toBe(false)
  })
})
