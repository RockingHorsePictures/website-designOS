import { describe, expect, it } from 'vitest'
import {
  allowedHosts,
  hostProblem,
  pageScripts,
  scriptConsentItems,
  scriptProblem,
  siteWideScripts,
} from '../../src/lib/site-scripts'
import { consentItems } from '../../src/lib/consent'
import { liveScriptSources } from '../../src/lib/csp'

const hosts = ['https://widget.example.com']
const settings = {
  analytics: { provider: 'ga4' },
  scriptHosts: [{ origin: 'https://widget.example.com' }, { origin: 'https://bad/path' }],
  scripts: [
    { label: 'Chat', src: 'https://widget.example.com/chat.js', category: 'marketing' },
    {
      label: 'Booking',
      src: 'https://widget.example.com/book.js',
      category: 'necessary',
      strategy: 'lazyOnload',
      pages: [{ id: 7 }],
    },
    { label: 'Stats', src: 'https://widget.example.com/s.js', category: 'analytics', pages: [8] },
    { label: 'Off', src: 'https://widget.example.com/off.js', enabled: false },
    // Its host was taken off the list after it was added.
    { label: 'Orphan', src: 'https://gone.example.org/x.js', category: 'marketing' },
  ],
}

describe('script slots', () => {
  it('accepts only https origins as hosts', () => {
    expect(hostProblem('https://widget.example.com')).toBeNull()
    expect(hostProblem('https://widget.example.com:8443')).toBeNull()
    for (const bad of [
      'http://widget.example.com',
      'https://widget.example.com/',
      'https://widget.example.com/path',
      'https://*.example.com',
      'https://localhost',
      'widget.example.com',
      '',
      null,
    ])
      expect(hostProblem(bad), String(bad)).toMatch(/https:\/\/host/)
    expect(allowedHosts(settings)).toEqual(hosts)
  })

  it('accepts only https files on an allowed host', () => {
    expect(scriptProblem('https://widget.example.com/chat.js?v=2', hosts)).toBeNull()
    expect(scriptProblem('https://evil.example.net/x.js', hosts)).toMatch(/allowed hosts/)
    expect(scriptProblem('https://widget.example.com.evil.net/x.js', hosts)).toMatch(/allowed/)
    for (const bad of [
      'http://widget.example.com/x.js',
      'javascript:alert(1)',
      'data:text/javascript,alert(1)',
      'https://user:pw@widget.example.com/x.js',
      '/local.js',
    ])
      expect(scriptProblem(bad, hosts), bad).toBeTruthy()
  })

  it('runs switched-on scripts site-wide or on their pages only', () => {
    expect(siteWideScripts(settings)).toEqual([
      {
        src: 'https://widget.example.com/chat.js',
        category: 'marketing',
        strategy: 'afterInteractive',
      },
    ])
    expect(pageScripts(settings, 7)).toEqual([
      { src: 'https://widget.example.com/book.js', category: 'necessary', strategy: 'lazyOnload' },
    ])
    expect(pageScripts(settings, '8').map((s) => s.category)).toEqual(['analytics'])
    expect(pageScripts(settings, 9)).toEqual([])
    expect(siteWideScripts({})).toEqual([])
  })

  it('asks visitors about every script outside Necessary, wherever it runs', () => {
    expect(scriptConsentItems(settings)).toEqual([
      'marketing:https://widget.example.com/chat.js',
      'analytics:https://widget.example.com/s.js',
    ])
    expect(consentItems(settings)).toEqual([
      'analytics:ga4',
      'marketing:https://widget.example.com/chat.js',
      'analytics:https://widget.example.com/s.js',
    ])
  })

  it('lets Live pages load from the allowed hosts', () => {
    expect(liveScriptSources({ scriptHosts: hosts })).toBe(
      "script-src 'self' https://widget.example.com",
    )
  })
})
