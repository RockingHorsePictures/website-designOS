import { describe, expect, it } from 'vitest'
import type { Field } from 'payload'
import { destinationField } from '../../src/cms/access'
import { findPattern, planRecord } from '../../src/lib/find-replace'

const config = [
  { name: 'title', type: 'text' },
  { name: 'slug', type: 'text' },
  { name: 'websiteURL', type: 'text' },
  { name: 'redirect', type: 'text', access: { update: destinationField } },
  {
    type: 'tabs',
    tabs: [
      {
        label: 'Content',
        fields: [
          { name: 'body', type: 'richText' },
          { name: 'composition', type: 'json' },
          {
            name: 'items',
            type: 'array',
            fields: [{ name: 'label', type: 'text' }],
          },
        ],
      },
    ],
  },
] as Field[]
const text = (t: string) => ({
  root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: t }] }] },
})
const doc = (extra: Record<string, unknown> = {}) => ({
  id: 1,
  title: 'Acme films',
  slug: 'acme-films',
  websiteURL: 'https://acme.example',
  redirect: '/acme',
  body: text('Acme makes films. ACME!'),
  composition: {
    root: { props: {} },
    content: [
      { type: 'Hero', props: { id: 'open', heading: 'Acme stories', href: '/acme' } },
      { type: 'Text', props: { id: 'shut', heading: 'About Acme' } },
    ],
  },
  items: [{ id: 'r1', label: 'Acme one' }],
  protection: {},
  ...extra,
})
const options = { find: 'Acme', replace: 'Northwind' }

describe('find and replace', () => {
  it('changes words people read, never slugs, addresses or visitor-data settings', () => {
    const { changes, plans } = planRecord(config, doc(), options)
    expect(changes.title).toBe('Northwind films')
    expect(changes).not.toHaveProperty('slug')
    expect(changes).not.toHaveProperty('websiteURL')
    expect(changes).not.toHaveProperty('redirect')
    expect(JSON.stringify(changes.body)).toContain('Northwind makes films. Northwind!')
    expect(changes.items).toEqual([{ id: 'r1', label: 'Northwind one' }])
    const sections = (changes.composition as { content: { props: Record<string, string> }[] })
      .content
    expect(sections[0].props).toEqual({ id: 'open', heading: 'Northwind stories', href: '/acme' })
    expect(plans.find((p) => p.field === 'body')?.count).toBe(2)
  })

  it('leaves locked fields and locked sections as they are, and says so', () => {
    const { changes, plans } = planRecord(
      config,
      doc({
        protection: {
          title: { state: 'locked', by: 'ana@example.test' },
          'section:shut': { state: 'locked' },
        },
      }),
      options,
    )
    expect(changes).not.toHaveProperty('title')
    expect(plans.find((p) => p.field === 'title')).toMatchObject({
      locked: true,
      count: 0,
      blocked: 1,
    })
    const composition = plans.find((p) => p.field === 'composition')!
    expect(composition).toMatchObject({ count: 1, blocked: 1, locked: false })
    const sections = (changes.composition as { content: { props: Record<string, string> }[] })
      .content
    expect(sections[1].props.heading).toBe('About Acme')
  })

  it('matches case and whole words when asked, and replaces text literally', () => {
    expect(findPattern({ find: 'acme', matchCase: true }).test('Acme')).toBe(false)
    expect(findPattern({ find: 'act', wholeWord: true }).test('actor')).toBe(false)
    expect(findPattern({ find: 'act', wholeWord: true }).test('an act.')).toBe(true)
    expect(findPattern({ find: 'a.c' }).test('abc')).toBe(false)
    const { changes } = planRecord(config, doc(), { find: 'films', replace: '$& and $1' })
    expect(changes.title).toBe('Acme $& and $1')
  })

  it('shows a before and after for each field', () => {
    const { plans } = planRecord(config, doc(), options)
    expect(plans.find((p) => p.field === 'title')?.examples).toEqual([
      { before: 'Acme films', after: 'Northwind films' },
    ])
  })
})
