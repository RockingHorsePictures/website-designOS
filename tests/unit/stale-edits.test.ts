import { afterEach, describe, expect, it } from 'vitest'
import { keepWhatTheFormCannotEdit } from '../../src/cms/protection'
import {
  backupKey,
  clearBackup,
  readBackup,
  sameComposition,
  writeBackup,
} from '../../src/editor/composer-backup'

const latest = {
  updatedAt: '2026-12-16T10:00:00.000Z',
  composition: { root: { props: {} }, content: ['newer'] },
  protection: { title: { state: 'approved' } },
}
const formSave = () => ({
  title: 'Renamed',
  updatedAt: '2026-12-16T09:00:00.000Z',
  composition: { root: { props: {} }, content: ['older'] },
  protection: {},
})
const rest = { payloadAPI: 'REST' as const, context: {} }

describe('a record form opened before a newer save', () => {
  it('keeps the newest sections and locks, and saves what the form edits', () => {
    const data: Record<string, unknown> = formSave()
    keepWhatTheFormCannotEdit(data, latest, rest)
    expect(data).toEqual({
      title: 'Renamed',
      updatedAt: '2026-12-16T09:00:00.000Z',
      composition: latest.composition,
      protection: latest.protection,
    })
  })
  it('changes nothing for an up-to-date form, other writers or a restored version', () => {
    const current: Record<string, unknown> = { ...formSave(), updatedAt: latest.updatedAt }
    keepWhatTheFormCannotEdit(current, latest, rest)
    expect(current.composition).toEqual(formSave().composition)
    for (const req of [
      { payloadAPI: 'local' as const, context: {} },
      { payloadAPI: 'REST' as const, context: { isRestoringVersion: true } },
    ]) {
      const data: Record<string, unknown> = formSave()
      keepWhatTheFormCannotEdit(data, latest, req)
      expect(data).toEqual(formSave())
    }
    const noVersion: Record<string, unknown> = { composition: ['sent'] }
    keepWhatTheFormCannotEdit(noVersion, latest, rest)
    expect(noVersion).toEqual({ composition: ['sent'] })
  })
})

describe('composer backup', () => {
  const store = new Map<string, string>()
  globalThis.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  } as unknown as Window & typeof globalThis
  afterEach(() => store.clear())

  it('keeps one copy per record and language, and forgets it after a week', () => {
    const key = backupKey('blocks', 4, 'fr')
    expect(key).toBe('designos-composer:blocks:4:fr')
    writeBackup(key, { content: [1] }, 'v1')
    expect(readBackup(key)).toMatchObject({ composition: { content: [1] }, base: 'v1' })
    expect(readBackup(key, Date.now() + 8 * 24 * 60 * 60 * 1000)).toBeNull()
    expect(store.has(key)).toBe(false)
    writeBackup(key, {}, 'v2')
    clearBackup(key)
    expect(readBackup(key)).toBeNull()
  })
  it('compares sections ignoring key order and Puck’s empty zones', () => {
    expect(
      sameComposition(
        { root: { props: {} }, content: [{ type: 'Intro', props: { id: 'a', heading: 'x' } }] },
        {
          zones: {},
          content: [{ props: { heading: 'x', id: 'a' }, type: 'Intro' }],
          root: { props: {} },
        },
      ),
    ).toBe(true)
    expect(sameComposition({ content: [1] }, { content: [2] })).toBe(false)
  })
})
