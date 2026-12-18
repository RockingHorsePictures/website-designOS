import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { comingSoonHTML } from '../../src/lib/coming-soon'
import { fill, interfaceText } from '../../src/lib/interface-text'

vi.mock('next/navigation', () => ({ usePathname: () => '/fr/about' }))
const { default: SiteError } = await import('../../src/public-site/error')
const { default: GlobalError } = await import('../../src/app/global-error')
const { InterfaceTextProvider } = await import('../../src/components/site/InterfaceText')

const failure = Object.assign(new Error('relation "secret_table" does not exist'), {
  digest: '1234567',
})

describe('error pages', () => {
  it('a page error offers a retry and the home page, with a reference and no details', () => {
    // As the site layout renders it: inside the phrases for the page's language.
    const html = renderToStaticMarkup(
      createElement(
        InterfaceTextProvider,
        { text: interfaceText('en') },
        createElement(SiteError, { error: failure, retry: () => {} }),
      ),
    )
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
    const html = comingSoonHTML('en')
    expect(html).toMatch(/^<!DOCTYPE html>/)
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).toContain('<h1>Coming soon</h1>')
    expect(html).not.toContain('<script')
    // In the language of the address, right to left where it reads that way.
    const french = comingSoonHTML('fr')
    expect(french).toContain('<html lang="fr" dir="ltr">')
    expect(french).toContain(`<h1>${interfaceText('fr').comingSoon}</h1>`)
    expect(french).not.toContain('Coming soon')
    expect(comingSoonHTML('ar')).toContain('<html lang="ar" dir="rtl">')
    expect(comingSoonHTML('xx')).toContain('<html lang="en"')
  })
  it('a page error reads in the page language', () => {
    const fr = interfaceText('fr')
    const html = renderToStaticMarkup(
      createElement(
        InterfaceTextProvider,
        { text: fr },
        createElement(SiteError, { error: failure, retry: () => {} }),
      ),
    )
    expect(html).toContain(`<h1>${fr.errorHeading}</h1>`)
    expect(html).toContain(fr.tryAgain)
    expect(html).toContain(fill(fr.errorReference, { code: '1234567' }))
    expect(html).not.toContain('Something went wrong')
  })
})
