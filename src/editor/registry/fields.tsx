import type { Field } from '@puckeditor/core'
import type { MediaSummary } from '../../components/sections'

// Composer field helpers, for Design OS's sections and a site's own (src/site/sections).
export const options = <T extends string>(pairs: [T, string][]) =>
  pairs.map(([value, label]) => ({ value, label }))
export const heading: Field = { type: 'text', label: 'Heading' }
export const body = (label = 'Text'): Field => ({
  type: 'textarea',
  label: `${label} (blank line = new paragraph; **bold**, [link](/path), "- " list)`,
})
export const link = (label: string): Field => ({
  type: 'object',
  label,
  objectFields: {
    label: { type: 'text', label: 'Label (describe the destination)' },
    href: { type: 'text', label: 'Destination (/page, https://…, mailto:)' },
  },
})
export function idPicker(label: string, items: { id: number; label: string }[]): Field<number[]> {
  return {
    type: 'custom',
    label,
    render: ({ value, onChange }) => (
      <fieldset>
        <legend>{label}</legend>
        {!items.length && <p>No records yet. Create them in the CMS first.</p>}
        {items.map((item) => (
          <label key={item.id} style={{ display: 'block' }}>
            <input
              type="checkbox"
              checked={(value || []).includes(item.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...(value || []), item.id]
                    : (value || []).filter((id) => id !== item.id),
                )
              }
            />
            {item.label}
          </label>
        ))}
      </fieldset>
    ),
  }
}
export function selectRecord(
  label: string,
  items: { id: number; label: string }[],
  empty: string,
): Field {
  return {
    type: 'custom',
    label,
    render: ({
      value,
      onChange,
      id,
    }: {
      value: number | null
      onChange: (v: number | null) => void
      id: string
    }) => (
      <label style={{ display: 'block' }}>
        {label}
        <select
          id={id}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
          style={{ display: 'block', width: '100%' }}
        >
          <option value="">{empty}</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    ),
  }
}
export function mediaField(label: string, media: MediaSummary[]): Field {
  return {
    type: 'object',
    label,
    objectFields: {
      image: selectRecord(
        'Image from the media library',
        media.map((m) => ({ id: m.id, label: m.alt || m.caption || `Image ${m.id}` })),
        'No image',
      ),
      alt: { type: 'text', label: 'Description for this use (optional)' },
      decorative: {
        type: 'radio',
        label: 'Decorative here?',
        options: [
          { label: 'No', value: false },
          { label: 'Yes (empty alt)', value: true },
        ],
      },
    },
  }
}
