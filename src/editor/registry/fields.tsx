import type { Field } from '@puckeditor/core'
import type { MediaSummary } from '../../components/sections'
// The widgets come through `#field-widgets` (./field-widgets.ts), never directly: on the server
// they resolve to nothing, so a site section's fields don't put the composer in public pages.
import {
  DateField,
  FocalField,
  LinkPickerField,
  MarkdownField,
  MediaPickerField,
} from '#field-widgets'
export { AnchorField } from '#field-widgets'

// Composer field helpers, for Design OS's sections and a site's own (src/site/sections).
export const options = <T extends string>(pairs: [T, string][]) =>
  pairs.map(([value, label]) => ({ value, label }))
// Headings can also be edited in place on the page (Puck's inline editing).
export const heading: Field = { type: 'text', label: 'Heading', contentEditable: true }
// Text with formatting: a toolbar over the Markdown the site renders (src/editor/MarkdownField.tsx).
export const body = (label = 'Text'): Field => ({
  type: 'custom',
  label,
  render: ({ value, onChange, readOnly }) => (
    <MarkdownField label={label} value={value as string} onChange={onChange} readOnly={readOnly} />
  ),
})
export const link = (label: string): Field => ({
  type: 'object',
  label,
  objectFields: {
    label: { type: 'text', label: 'Label (describe the destination)' },
    href: linkDestination('Destination'),
  },
})
// A calendar date, stored as YYYY-MM-DD ('' for none).
export const dateField = (label: string): Field => ({
  type: 'custom',
  label,
  render: ({ value, onChange, readOnly }) => (
    <DateField label={label} value={value as string} onChange={onChange} readOnly={readOnly} />
  ),
})
// A link destination: typed, or chosen from pages, records and section anchors.
export const linkDestination = (label: string): Field => ({
  type: 'custom',
  label,
  render: ({ value, onChange, readOnly }) => (
    <LinkPickerField
      label={label}
      value={value as string}
      onChange={onChange}
      readOnly={readOnly}
    />
  ),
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
// An image: the picker opens the whole media library (src/editor/MediaPicker.tsx). The second
// argument is no longer needed (the picker loads the library itself); it is accepted so sections
// written for earlier versions keep working.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function mediaField(label: string, _media?: MediaSummary[]): Field {
  return {
    type: 'object',
    label,
    objectFields: {
      image: {
        type: 'custom',
        label: 'Image',
        render: ({ value, onChange, readOnly }) => (
          <MediaPickerField
            label="Image"
            value={value as number | null}
            onChange={onChange}
            readOnly={readOnly}
          />
        ),
      },
      alt: { type: 'text', label: 'Description for this use (optional)' },
      decorative: {
        type: 'radio',
        label: 'Decorative here?',
        options: [
          { label: 'No', value: false },
          { label: 'Yes (empty alt)', value: true },
        ],
      },
      focal: {
        type: 'custom',
        label: 'Focal point here',
        render: ({ name, value, onChange, readOnly }) => (
          <FocalField
            label="Focal point here"
            name={name}
            value={value as { x: number; y: number } | null | undefined}
            onChange={onChange}
            readOnly={readOnly}
          />
        ),
      },
      phoneImage: {
        type: 'custom',
        label: 'Image on phones (optional)',
        render: ({ value, onChange, readOnly }) => (
          <MediaPickerField
            label="Image on phones (optional)"
            value={(value as number | null | undefined) ?? null}
            onChange={onChange}
            readOnly={readOnly}
          />
        ),
      },
    },
  }
}
