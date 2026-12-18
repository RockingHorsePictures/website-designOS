'use client'
import { FieldLabel, useFormFields } from '@payloadcms/ui'
import type { FieldLabelClientProps, StaticLabel } from 'payload'

// The label of every lockable field (src/cms/protection.ts, lockAware) with its approval or lock
// beside it. A locked field is also read-only. The badge opens Approvals & locks, where it can be
// unlocked, or an unlock asked for.
type Policy = { state: string; by?: string; at?: string }
type Field = { name?: string; label?: StaticLabel; required?: boolean; localized?: boolean }

const day = (at?: string) =>
  at ? new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' }) : ''

export function LockLabel(props: FieldLabelClientProps) {
  const field = (props.field || {}) as Field
  const policy = useFormFields(([fields]) =>
    field.name
      ? (fields.protection?.value as Record<string, Policy> | undefined)?.[field.name]
      : undefined,
  )
  const label = (
    <FieldLabel
      {...props}
      label={props.label ?? field.label ?? field.name}
      required={props.required ?? field.required}
      localized={props.localized ?? field.localized}
    />
  )
  if (policy?.state !== 'locked' && policy?.state !== 'approved') return label
  const locked = policy.state === 'locked'
  const detail = `${locked ? 'Locked' : 'Approved'}${policy.by ? ` by ${policy.by}` : ''}${policy.at ? ` on ${day(policy.at)}` : ''}${locked ? '. Unlock it in Approvals & locks to change it.' : '. Still editable.'}`
  return (
    <div className="dos-lock-label">
      {label}
      <a
        href="#approvals"
        className={`dos-lock-badge${locked ? ' is-locked' : ''}`}
        title={detail}
        aria-label={detail}
        onClick={() => {
          const panel = document.getElementById('approvals')
          if (panel instanceof HTMLDetailsElement) panel.open = true
        }}
      >
        {locked ? 'Locked' : 'Approved'}
      </a>
    </div>
  )
}
