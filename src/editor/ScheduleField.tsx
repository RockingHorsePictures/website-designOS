'use client'
import { useId } from 'react'
import { describeSchedule, renderTime, type Schedule } from '../lib/schedule'

// A section's schedule: shown from and/or until a date and time, in the editor's own time zone,
// stored as an exact moment. Both empty: always shown.
const toLocal = (iso?: string | null) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
const fromLocal = (value: string) => (value ? new Date(value).toISOString() : '')

export function ScheduleField({
  value,
  onChange,
  readOnly,
}: {
  value: Schedule | undefined
  onChange: (value: Schedule) => void
  readOnly?: boolean
}) {
  // Puck renders the fields panel twice (one hidden), so its field ids are not unique.
  const id = useId()
  const schedule = value ?? {}
  const set = (key: 'from' | 'until') => (event: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...schedule, [key]: fromLocal(event.target.value) })
  const backwards =
    schedule.from && schedule.until && Date.parse(schedule.from) >= Date.parse(schedule.until)
  return (
    <div className="dos-link-field">
      <label htmlFor={`${id}-from`} className="dos-link-label">
        Show from (optional)
      </label>
      <input
        id={`${id}-from`}
        type="datetime-local"
        value={toLocal(schedule.from)}
        readOnly={readOnly}
        onChange={set('from')}
      />
      <label htmlFor={`${id}-until`} className="dos-link-label">
        Show until (optional)
      </label>
      <input
        id={`${id}-until`}
        type="datetime-local"
        value={toLocal(schedule.until)}
        readOnly={readOnly}
        onChange={set('until')}
      />
      <p className="dos-link-hint" role={backwards ? 'alert' : undefined}>
        {backwards
          ? 'Choose an end after the start.'
          : describeSchedule(schedule, renderTime()) ||
            'Leave both empty to always show this section. Times are in your time zone.'}
      </p>
    </div>
  )
}
