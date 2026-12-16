'use client'
import { useId } from 'react'

// A calendar date for composer fields, stored as YYYY-MM-DD ('' for none).
export function DateField({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string
  value: string | undefined
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  const id = useId()
  return (
    <div className="dos-link-field">
      <label htmlFor={id} className="dos-link-label">
        {label}
      </label>
      <div className="dos-link-row">
        <input
          id={id}
          type="date"
          value={value || ''}
          readOnly={readOnly}
          onChange={(event) => onChange(event.target.value)}
        />
        {value && !readOnly ? (
          <button type="button" onClick={() => onChange('')}>
            Clear
          </button>
        ) : null}
      </div>
    </div>
  )
}
