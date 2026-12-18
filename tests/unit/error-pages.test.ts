import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { comingSoonHTML } from '../../src/lib/coming-soon'

vi.mock('next/navigation', () => ({ usePathname: () => '/fr/about' }))
const { default: SiteError } = await import('../../src/public-site/error')
const { default: GlobalError } = await import('../../src/app/global-error')

const failure = Object.assign(new Error('relation "secret_table" does not exist'), {
  digest: '1234567',
})

describe('error pages', () => {
  it('a page error offers a retry and the home page, with a reference and no details', () => {
    const html = renderToStaticMarkup(createElement(SiteError, { error: failure, retry: () => {} }))
    expect(html).toContain('<h1>Something went wrong</h1>')
    expect(html).toContain('Try again')
    // The home link keeps the visitor's language.
    expect(html).toContain('href="/fr"')
    expect(html).toContain('Reference: 1234567')
    expect(html).not.toContain('secret_table')
  })
  it('a layout error replaces the whole document, with its own styles', () => {
    const html = renderToStaticMarkup(
      createElement(GlobalError, { error: failure, retry: () => {} }),
    )
    expect(html).toMatch(/^<html lang="en">.*<body style="margin:0">/s)
    expect(html).toContain('<title>Something went wrong</title>')
    expect(html).toContain('Reference: 1234567')
    expect(html).not.toContain('secret_table')
    // A thrown value that isn't an Error still renders.
    expect(
      renderToStaticMarkup(createElement(GlobalError, { error: 'x', retry: () => {} })),
    ).not.toContain('Reference')
  })
  it('Coming soon is a complete page that asks not to be indexed', () => {
    const html = comingSoonHTML()
    expect(html).toMatch(/^<!DOCTYPE html>/)
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).toContain('<h1>Coming soon</h1>')
    expect(html).not.toContain('<script')
  })
})
