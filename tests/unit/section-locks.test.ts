import { describe, expect, it } from 'vitest'
import type { ComponentData, Config, Permissions } from '@puckeditor/core'
import type { Field, PayloadRequest } from 'payload'
import { checkProtection } from '../../src/cms/protection'
import { compositionSections, sectionLabel } from '../../src/cms/section-locks'
import { withSectionLocks } from '../../src/editor/composer-locks'

const intro = (id: string, heading: string) => ({
  type: 'Intro',
  props: { id, heading, body: '', style: 'plain' },
})
const columns = (id: string, ...first: ReturnType<typeof intro>[]) => ({
  type: 'Columns',
  props: { id, layout: '1-1', align: 'start', first, second: [], third: [] },
})
const page = (...content: object[]) => ({ root: { props: {} }, content })
const fields = [{ name: 'composition', type: 'json' }] as Field[]
const req = {
  user: { role: 'editor', email: 'ana@example.test' },
  context: {},
} as unknown as PayloadRequest
const locked = { 'section:keep': { state: 'locked' as const, by: 'ana@example.test' } }
const save = (before: object, after: object) =>
  checkProtection({
    data: { composition: after },
    originalDoc: { composition: before, protection: locked },
    req,
    fields,
  })

describe('section locks', () => {
  it('finds sections inside Columns and names them by kind and heading', () => {
    const composition = page(columns('cols', intro('keep', 'Keep me')), intro('b', ''))
    expect(compositionSections(composition).map((s) => s.props?.id)).toEqual(['cols', 'keep', 'b'])
    expect(sectionLabel(compositionSections(composition)[1])).toBe('Introduction section “Keep me”')
    expect(sectionLabel(compositionSections(composition)[2])).toBe('Introduction section')
  })

  it('refuses changing or removing a locked section, wherever it is saved from', async () => {
    const before = page(intro('keep', 'Keep me'), intro('free', 'Free'))
    await expect(
      save(before, page(intro('keep', 'Changed'), intro('free', 'Free'))),
    ).rejects.toThrow('The Introduction section “Keep me” is locked by ana@example.test.')
    await expect(save(before, page(intro('free', 'Free')))).rejects.toMatchObject({ status: 423 })
    // Moving it into Columns keeps it; so does changing what is around it.
    await expect(
      save(before, page(intro('free', 'Changed'), columns('c', intro('keep', 'Keep me')))),
    ).resolves.toBeTruthy()
  })

  it('locks the sections inside locked Columns with them', async () => {
    const lockedColumns = { 'section:cols': { state: 'locked' as const } }
    await expect(
      checkProtection({
        data: { composition: page(columns('cols', intro('a', 'Changed'))) },
        originalDoc: {
          composition: page(columns('cols', intro('a', 'Inside'))),
          protection: lockedColumns,
        },
        req,
        fields,
      }),
    ).rejects.toMatchObject({ status: 423 })
  })

  it('makes locked sections read-only in the composer, but still movable', () => {
    const config = withSectionLocks(
      {
        components: { Intro: { render: () => null }, Columns: { render: () => null } },
      } as never as Config,
      { current: { keep: {}, cols: {} } },
    )
    const all: Partial<Permissions> = {
      edit: true,
      delete: true,
      drag: true,
      duplicate: true,
      insert: true,
    }
    const resolve = (type: string, item: object, parent: object | null = null) =>
      config.components[type].resolvePermissions!(
        item as ComponentData,
        {
          permissions: all,
          parent: parent as ComponentData | null,
        } as never,
      )
    expect(resolve('Intro', intro('keep', ''))).toMatchObject({
      edit: false,
      delete: false,
      drag: true,
    })
    expect(resolve('Intro', intro('inner', ''), columns('cols'))).toMatchObject({
      edit: false,
      drag: false,
    })
    expect(resolve('Columns', columns('outer', intro('keep', '')))).toMatchObject({
      edit: true,
      delete: false,
    })
    expect(resolve('Intro', intro('free', ''))).toEqual(all)
  })
})
