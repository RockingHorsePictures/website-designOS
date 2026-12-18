// node --test 'rehearsal/*.test.mjs': the rehearsal's content comparison (rehearsal/compare.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { compareContent } from './compare.mjs'

const site = (collections, globals = {}) => ({ collections, globals })

test('new fields are allowed; a changed or missing value is reported', () => {
  const before = site(
    { pages: [{ id: 1, title: 'Home', tags: ['a'] }] },
    { theme: { colour: 'red' } },
  )
  const added = site(
    { pages: [{ id: 1, title: 'Home', tags: ['a'], summary: 'new' }] },
    { theme: { colour: 'red', dark: 'blue' } },
  )
  assert.deepEqual(compareContent(before, added), [])
  const changed = site({ pages: [{ id: 1, title: 'Start', tags: [] }] }, {})
  assert.deepEqual(compareContent(before, changed), [
    'pages 1.title: "Home" → "Start"',
    'pages 1.tags: had 1 items, now 0',
    'theme: the global is gone',
  ])
  assert.deepEqual(compareContent(before, site({ pages: [] }, before.globals)), [
    'pages 1: the record is gone',
  ])
})

test('the numeric order may become the drag-and-drop key only in the same order', () => {
  const before = site({
    services: [
      { id: 1, title: 'A', order: 2 },
      { id: 2, title: 'B', order: 1 },
      { id: 3, title: 'C', order: null },
    ],
  })
  const kept = site({
    services: [
      { id: 1, title: 'A', _order: 'a1' },
      { id: 2, title: 'B', _order: 'a0' },
      { id: 3, title: 'C', _order: 'a2' },
    ],
  })
  assert.deepEqual(compareContent(before, kept), [])
  const reordered = structuredClone(kept)
  reordered.collections.services[2]._order = 'Zz'
  assert.deepEqual(compareContent(before, reordered), [
    'services: order became _order, but listed 2,1,3 before, 3,2,1 after',
  ])
  // Without the new key on every record, it isn't a replacement: the old values are missing.
  const partial = structuredClone(kept)
  delete partial.collections.services[0]._order
  assert.deepEqual(compareContent(before, partial), [
    'services 1.order: 2 → undefined',
    'services 2.order: 1 → undefined',
  ])
})
