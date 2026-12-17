import { createVerify, generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  bingDate,
  mergeInspections,
  pagesToInspect,
  questionLike,
  searchGaps,
  searchWindow,
  sumBing,
  totalsOf,
} from '../../src/lib/search-data'
import { searchConfig, serviceAccountJWT } from '../../src/lib/search-console'

const page = (text: string, asked: string[] = []) => ({ text, asked })

describe('search gaps', () => {
  const google = [
    { query: 'How much does a website audit cost', clicks: 0, impressions: 40, position: 8 },
    { query: 'what is answer engine optimisation', clicks: 2, impressions: 30, position: 5 },
    { query: 'website audit london', clicks: 1, impressions: 25, position: 14.2 },
    { query: 'acme studio reviews', clicks: 5, impressions: 50, position: 1.5 },
    { query: 'web design', clicks: 9, impressions: 90, position: 3 },
    { query: 'rare question?', clicks: 0, impressions: 3, position: 20 },
  ]
  const bing = [{ query: 'website audit  London', clicks: 0, impressions: 15, position: 20 }]
  const gaps = searchGaps({
    google,
    bing,
    pages: [page('Answer engine optimisation is how assistants find and quote a site.')],
    questions: [],
    topics: ['Web design'],
    brand: ['Acme Studio'],
  })
  it('finds unanswered questions and searches past the first page', () => {
    expect(gaps.map((g) => [g.kind, g.text])).toEqual([
      ['question', 'how much does a website audit cost'],
      ['topic', 'website audit london'],
    ])
  })
  it('merges Google and Bing for the same search', () => {
    const london = gaps.find((g) => g.text === 'website audit london')!
    expect(london.impressions).toBe(40)
    expect(london.engines).toEqual(['google', 'bing'])
    expect(london.position).toBe(16.4)
  })
  it('leaves out what the strategy already lists', () => {
    const again = searchGaps({
      google,
      pages: [],
      questions: ['How much does a website audit cost?', 'What is answer engine optimisation?'],
      topics: ['website audit london', 'web design'],
      brand: ['Acme Studio'],
    })
    expect(again).toEqual([])
  })
  it('recognises questions', () => {
    expect(questionLike('How do I start')).toBe(true)
    expect(questionLike('pricing for audits?')).toBe(true)
    expect(questionLike('howard street studio')).toBe(false)
  })
})

describe('search data shapes', () => {
  it('uses the 28 settled days', () => {
    expect(searchWindow(new Date('2026-12-17T05:00:00Z'))).toEqual({
      from: '2026-11-18',
      to: '2026-12-15',
    })
  })
  it('reads Bing dates and adds its daily rows', () => {
    expect(bingDate('/Date(1316156400000-0700)/')).toBe('2011-09-16T07:00:00.000Z')
    expect(bingDate('nope')).toBeNull()
    const rows = sumBing(
      [
        {
          Query: 'a',
          Clicks: 1,
          Impressions: 10,
          AvgImpressionPosition: 4,
          Date: '/Date(1765000000000)/',
        },
        {
          Query: 'a',
          Clicks: 2,
          Impressions: 30,
          AvgImpressionPosition: 8,
          Date: '/Date(1765100000000)/',
        },
        {
          Query: 'old',
          Clicks: 9,
          Impressions: 9,
          AvgImpressionPosition: 1,
          Date: '/Date(1000000000000)/',
        },
      ],
      '2025-01-01',
    )
    expect(rows).toEqual([{ query: 'a', clicks: 3, impressions: 40, position: 7 }])
    expect(totalsOf(rows)).toEqual({ clicks: 3, impressions: 40, position: 7 })
    expect(totalsOf([])).toBeNull()
  })
  it('inspects pages never inspected first, then the oldest, and forgets removed pages', () => {
    const before = [
      { path: '/a', verdict: 'PASS', coverage: '', at: '2026-12-01' },
      { path: '/b', verdict: 'PASS', coverage: '', at: '2026-11-01' },
      { path: '/gone', verdict: 'FAIL', coverage: '', at: '2026-10-01' },
    ]
    expect(pagesToInspect(['/a', '/b', '/c'], before, 2)).toEqual(['/c', '/b'])
    const fresh = [
      {
        path: '/c',
        verdict: 'NEUTRAL',
        coverage: 'Discovered - currently not indexed',
        at: '2026-12-17',
      },
    ]
    expect(mergeInspections(['/a', '/b', '/c'], before, fresh).map((i) => i.path)).toEqual([
      '/a',
      '/b',
      '/c',
    ])
  })
})

describe('connections', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  const key = JSON.stringify({
    client_email: 'reader@project.iam.gserviceaccount.com',
    private_key: pem,
  })
  it('reads the service account key as JSON or base64, and the Bing key', () => {
    const plain = searchConfig(
      { GOOGLE_SEARCH_CONSOLE_CREDENTIALS: key, BING_WEBMASTER_API_KEY: 'k' },
      'https://example.com',
    )
    expect(plain.google).toMatchObject({
      clientEmail: 'reader@project.iam.gserviceaccount.com',
      property: 'https://example.com/',
    })
    expect(plain.bing).toEqual({ key: 'k', site: 'https://example.com/' })
    const encoded = searchConfig(
      {
        GOOGLE_SEARCH_CONSOLE_CREDENTIALS: Buffer.from(key).toString('base64'),
        GOOGLE_SEARCH_CONSOLE_PROPERTY: 'sc-domain:example.com',
      },
      'https://example.com',
    )
    expect(encoded.google?.property).toBe('sc-domain:example.com')
    expect(searchConfig({}, 'https://example.com')).toEqual({
      google: null,
      bing: null,
      problems: [],
    })
    expect(
      searchConfig({ GOOGLE_SEARCH_CONSOLE_CREDENTIALS: 'not a key' }, 'x').problems,
    ).toHaveLength(1)
  })
  it('signs the service account assertion with RS256', () => {
    const jwt = serviceAccountJWT(
      { clientEmail: 'reader@project.iam.gserviceaccount.com', privateKey: pem },
      new Date('2026-12-17T05:00:00Z'),
      'https://oauth2.googleapis.com/token',
    )
    const [head, claims, signature] = jwt.split('.')
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    })
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({
      iss: 'reader@project.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/webmasters.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1797483600,
      exp: 1797487200,
    })
    const ok = createVerify('RSA-SHA256')
      .update(`${head}.${claims}`)
      .verify(publicKey, Buffer.from(signature, 'base64url'))
    expect(ok).toBe(true)
  })
})
