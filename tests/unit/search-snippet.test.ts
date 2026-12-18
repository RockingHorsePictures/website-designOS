import { describe, expect, it } from 'vitest'
import {
  clip,
  displayURL,
  lengthAdvice,
  searchDescription,
  searchTitle,
} from '../../src/lib/search/snippet'

describe('search result text', () => {
  it('uses the search title, else the page title and company (the home page: the company)', () => {
    const base = { title: 'About', slug: 'about', collection: 'pages' as const, company: 'Acme' }
    expect(searchTitle(base)).toBe('About | Acme')
    expect(searchTitle({ ...base, seoTitle: '  Who we are  ' })).toBe('Who we are')
    expect(searchTitle({ ...base, slug: 'home' })).toBe('Acme')
    expect(searchTitle({ ...base, company: '' })).toBe('About')
  })
  it('uses the search description, else the summary, else the site description', () => {
    expect(searchDescription({ seoDescription: 'A', summary: 'B', siteDescription: 'C' })).toBe('A')
    expect(searchDescription({ seoDescription: ' ', summary: 'B', siteDescription: 'C' })).toBe('B')
    expect(searchDescription({ siteDescription: 'C' })).toBe('C')
    expect(searchDescription({ summary: 'B', locked: true })).toBe(
      'This page is password protected.',
    )
  })
  it('advises on length', () => {
    expect(lengthAdvice('title', '').tone).toBe('empty')
    expect(lengthAdvice('title', 'Short').tone).toBe('short')
    expect(lengthAdvice('title', 'A title of a perfectly reasonable length').tone).toBe('good')
    expect(lengthAdvice('title', 'x'.repeat(61))).toMatchObject({ tone: 'long', length: 61 })
    expect(lengthAdvice('description', 'x'.repeat(140)).label).toBe(
      '140 characters · a good length',
    )
  })
  it('shortens at a word and shows the address as results do', () => {
    expect(clip('Short enough', 60)).toBe('Short enough')
    const long = clip('Brand strategy, naming and identity for growing companies in London', 40)
    expect(long.endsWith('…')).toBe(true)
    expect(long.length).toBeLessThanOrEqual(40)
    expect(long).toBe('Brand strategy, naming and identity for…')
    expect(displayURL('https://www.acme.com', 'services', 'brand')).toBe(
      'www.acme.com › services › brand',
    )
    expect(displayURL('https://www.acme.com', 'pages', 'home')).toBe('www.acme.com')
  })
})
