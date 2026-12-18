import { describe, expect, it } from 'vitest'
import {
  aiSource,
  bucketOf,
  counterKeys,
  formatVital,
  measuredPath,
  otherPath,
  p75,
  rating,
  readBeacon,
  vitalEdges,
  vitalThresholds,
  vitalNames,
} from '../../src/lib/measure'

describe('AI assistant visits', () => {
  it('recognises each assistant by its referring site', () => {
    expect(aiSource('https://chatgpt.com/')).toBe('chatgpt')
    expect(aiSource('https://chat.openai.com/c/abc')).toBe('chatgpt')
    expect(aiSource('https://www.perplexity.ai/search?q=x')).toBe('perplexity')
    expect(aiSource('https://claude.ai/chat/123')).toBe('claude')
    expect(aiSource('https://copilot.microsoft.com/')).toBe('copilot')
    expect(aiSource('https://gemini.google.com/app')).toBe('gemini')
  })
  it('recognises utm_source tags when there is no referrer', () => {
    expect(aiSource(null, 'chatgpt.com')).toBe('chatgpt')
    expect(aiSource('', 'Perplexity')).toBe('perplexity')
    expect(aiSource(undefined, 'claude.ai')).toBe('claude')
  })
  it('ignores look-alike and ordinary sites', () => {
    expect(aiSource('https://claude.ai.example.com/')).toBeNull()
    expect(aiSource('https://notchatgpt.com/')).toBeNull()
    expect(aiSource('https://www.google.com/')).toBeNull()
    expect(aiSource('not a url', 'newsletter')).toBeNull()
    expect(aiSource(null, null)).toBeNull()
  })
})

describe('measured paths', () => {
  it('keeps only the path, without query, fragment or trailing slash', () => {
    expect(measuredPath('/Services/?utm_source=x#top')).toBe('/services')
    expect(measuredPath('/')).toBe('/')
    expect(measuredPath('/fr/blog/post-1')).toBe('/fr/blog/post-1')
  })
  it('counts anything odd or private as other', () => {
    for (const value of [
      42,
      null,
      'https://x.test/',
      '/a b',
      '/<script>',
      '//evil',
      '/admin',
      '/api/measure',
      '/preview/x',
      `/${'a'.repeat(200)}`,
    ])
      expect(measuredPath(value)).toBe(otherPath)
  })
})

describe('Core Web Vitals', () => {
  it('has every threshold as a bucket edge, so ratings from buckets are exact', () => {
    for (const name of vitalNames)
      for (const threshold of vitalThresholds[name]) expect(vitalEdges(name)).toContain(threshold)
  })
  it('puts values in buckets and rates them', () => {
    expect(bucketOf('LCP', 2400)).toBe(vitalEdges('LCP').indexOf(2500))
    expect(bucketOf('LCP', 99999)).toBe(vitalEdges('LCP').length - 1)
    expect(bucketOf('CLS', 0)).toBe(0)
    expect(rating('LCP', 2500)).toBe('good')
    expect(rating('INP', 300)).toBe('needs-improvement')
    expect(rating('CLS', 0.3)).toBe('poor')
  })
  it('takes the 75th percentile from bucket counts', () => {
    const counts = new Map<number, number>()
    for (const v of [1000, 1200, 1500, 5000]) {
      const b = bucketOf('LCP', v)
      counts.set(b, (counts.get(b) ?? 0) + 1)
    }
    expect(p75('LCP', counts)).toEqual({ value: 1500, samples: 4 })
    expect(p75('LCP', {})).toBeNull()
  })
  it('formats values for people', () => {
    expect(formatVital('LCP', 2500)).toBe('2.5 s')
    expect(formatVital('INP', 200)).toBe('200 ms')
    expect(formatVital('CLS', 0.1)).toBe('0.10')
  })
})

describe('the beacon', () => {
  it('keeps only what is stored', () => {
    const events = readBeacon({
      events: [
        {
          t: 'visit',
          path: '/about?x=1',
          landing: true,
          ref: 'https://claude.ai/chat/1',
          utm: null,
          ip: '1.2.3.4',
        },
        { t: 'visit', path: '/contact', landing: false, ref: 'https://claude.ai/' },
        { t: 'vital', path: '/about', name: 'LCP', value: 1800, device: 'phone' },
        { t: 'vital', path: '/about', name: 'XYZ', value: 1 },
        { t: 'vital', path: '/about', name: 'CLS', value: -1 },
        { t: 'vital', path: '/about', name: 'INP', value: Infinity },
        'junk',
      ],
    })
    expect(events).toEqual([
      { kind: 'visit', path: '/about', source: 'claude' },
      // Only the first page of a visit says where it came from.
      { kind: 'visit', path: '/contact', source: null },
      {
        kind: 'vital',
        path: '/about',
        name: 'LCP',
        bucket: bucketOf('LCP', 1800),
        device: 'phone',
      },
    ])
  })
  it('takes at most 20 items and nothing from malformed bodies', () => {
    expect(
      readBeacon({ events: Array.from({ length: 50 }, () => ({ t: 'visit', path: '/' })) }),
    ).toHaveLength(20)
    expect(readBeacon(null)).toEqual([])
    expect(readBeacon({ events: 'x' })).toEqual([])
  })
  it('counts an assistant visit towards all visits and that assistant', () => {
    expect(counterKeys({ kind: 'visit', path: '/', source: 'gemini' })).toEqual([
      { kind: 'visit', key: 'all' },
      { kind: 'visit', key: 'gemini' },
    ])
    expect(counterKeys({ kind: 'visit', path: '/', source: null })).toEqual([
      { kind: 'visit', key: 'all' },
    ])
    expect(
      counterKeys({ kind: 'vital', path: '/', name: 'CLS', bucket: 3, device: 'desktop' }),
    ).toEqual([{ kind: 'vital', key: 'CLS:desktop:3' }])
  })
})
