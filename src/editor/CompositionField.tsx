'use client'
import { useDocumentInfo, useField, useLocale } from '@payloadcms/ui'
import type { JSONFieldClientComponent } from 'payload'
import { compositionSchema, sectionMeta } from './registry/schema'

export const CompositionField: JSONFieldClientComponent = ({ path }) => {
  const { value } = useField({ path })
  const { id, collectionSlug } = useDocumentInfo()
  const locale = useLocale()
  const result = compositionSchema.safeParse(value)
  // The composer opens pages by default: a reusable block names its collection, and both open in
  // the language being edited here.
  const composer = `/editor/${id}?${new URLSearchParams({
    ...(collectionSlug === 'blocks' ? { collection: 'blocks' } : {}),
    ...(locale?.code ? { locale: locale.code } : {}),
  })}`
  return (
    <div style={{ padding: '1rem', border: '1px solid currentColor' }}>
      <h3>Page sections</h3>
      {result.success ? (
        <ol>
          {result.data.content.map((s) => (
            <li key={s.props.id}>
              {sectionMeta[s.type].label}
              {'heading' in s.props && s.props.heading ? ` — ${s.props.heading}` : ''}
            </li>
          ))}
        </ol>
      ) : (
        <p>No valid sections yet.</p>
      )}
      {id ? (
        <a href={composer}>Open {collectionSlug === 'blocks' ? 'block' : 'page'} composer</a>
      ) : (
        <p>Save this page as a draft to open the composer.</p>
      )}
      <p>
        Save changes in this form before opening the composer. The composer saves drafts; publish
        from this page after review.
      </p>
    </div>
  )
}
