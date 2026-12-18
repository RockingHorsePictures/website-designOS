import { describe, expect, it } from 'vitest'
import type { Field } from 'payload'
import { editableFields, lockAware, lockableFields, lockedMessage } from '../../src/cms/protection'
import { signOffField } from '../../src/cms/access'

const locked = { protection: { summary: { state: 'locked', by: 'ana@example.test' } } }
type Access = (args: Record<string, unknown>) => boolean | Promise<boolean>
const update = (field: Field) => (field as { access?: { update?: Access } }).access!.update!

describe('locks', () => {
  const fields = lockAware([
    { name: 'summary', type: 'textarea' },
    { name: 'composition', type: 'json' },
    {
      type: 'row',
      fields: [{ name: 'owner', type: 'text', access: { update: () => false } }],
    },
  ] as Field[])

  it('shows a locked field read-only in the form, and lets a save reach the lock check', () => {
    // Payload asks for the form's permissions without siblingData; a save passes it.
    expect(update(fields[0])({ doc: locked })).toBe(false)
    expect(update(fields[0])({ doc: locked, siblingData: {} })).toBe(true)
    expect(update(fields[0])({ doc: { protection: {} } })).toBe(true)
  })

  it('keeps a field’s own access rule, and leaves what the form cannot edit alone', () => {
    const row = fields[2] as { fields: Field[] }
    expect(update(row.fields[0])({ doc: {}, siblingData: {} })).toBe(false)
    expect((fields[1] as { access?: unknown }).access).toBeUndefined()
  })

  it('keeps every field read-only for reviewers except sign-offs', () => {
    const [summary, signOff] = lockAware([
      { name: 'summary', type: 'textarea' },
      { name: 'claimsReviewed', type: 'checkbox', access: { update: signOffField } },
    ] as Field[])
    const reviewer = { req: { user: { role: 'reviewer' } }, doc: {}, siblingData: {} }
    expect(update(summary)(reviewer)).toBe(false)
    expect(update(signOff)(reviewer)).toBe(true)
    const contributor = { req: { user: { role: 'contributor' } }, doc: {}, siblingData: {} }
    expect(update(summary)(contributor)).toBe(true)
    expect(update(signOff)(contributor)).toBe(false)
  })

  it('puts the lock badge beside each lockable label', () => {
    expect((fields[0] as { admin: { components: { Label: string } } }).admin.components.Label).toBe(
      '/src/editor/LockBadge#LockLabel',
    )
  })

  it('names unlabelled fields as the admin does', () => {
    expect(editableFields([{ name: 'seoTitle', type: 'text' }] as Field[])[0].label).toBe(
      'Seo Title',
    )
  })

  it('never offers an upload’s own file details for locking', () => {
    const names = lockableFields({
      upload: true,
      fields: [
        { name: 'alt', type: 'text' },
        { name: 'filename', type: 'text' },
        { name: 'width', type: 'number' },
      ] as Field[],
    }).map((field) => field.name)
    expect(names).toEqual(['alt'])
  })

  it('refuses a change by naming the field and who locked it', () => {
    expect(lockedMessage('Summary', { state: 'locked', by: 'ana@example.test' })).toBe(
      '“Summary” is locked by ana@example.test. Ask them or an administrator to unlock it in Approvals & locks before changing it.',
    )
    expect(lockedMessage('Summary')).toBe(
      '“Summary” is locked. Ask an administrator to unlock it in Approvals & locks before changing it.',
    )
  })
})
