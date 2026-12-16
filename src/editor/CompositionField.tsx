'use client'
import { useAuth, useDocumentInfo, useField, useLocale } from '@payloadcms/ui'
import { canEdit } from '../lib/roles'
import type { JSONFieldClientComponent } from 'payload'
import { sectionMeta } from './registry/schema'
import { diagnoseComposition } from './registry/diagnose'

export const CompositionField: JSONFieldClientComponent = ({ path }) => {
  const { value } = useField({ path })
  const { id, collectionSlug } = useDocumentInfo()
  const locale = useLocale()
  const { user } = useAuth()
  const found = diagnoseComposition(value, collectionSlug === 'blocks' ? 'blocks' : 'pages')
  // The composer opens pages by default: a reusable block names its collection, and both open in
  // the language being edited here.
  const composer = `/editor/${id}?${new URLSearchParams({
    ...(collectionSlug === 'blocks' ? { collection: 'blocks' } : {}),
    ...(locale?.code ? { locale: locale.code } : {}),
  })}`
  return (
    <div style={{ padding: '1rem', border: '1px solid currentColor' }}>
      <h3>Page sections</h3>
      {found.state === 'valid' && found.composition.content.length > 0 ? (
        <ol>
          {found.composition.content.map((s) => (
            <li key={s.props.id}>
              {sectionMeta[s.type].label}
              {'heading' in s.props && s.props.heading ? ` — ${s.props.heading}` : ''}
            </li>
          ))}
        </ol>
      ) : found.state === 'invalid' ? (
        <p role="alert">
          {found.sections.length || 'Some'} section{found.sections.length === 1 ? '' : 's'} need
          repair before this can be saved. Open the composer to repair or remove just those
          sections; the others are kept as they are.
        </p>
      ) : (
        <p>No sections yet.</p>
      )}
      {!canEdit(user as { role?: string } | null) ? (
        <p>Reviewers see the sections here and the whole page in Preview.</p>
      ) : id ? (
        <a href={composer}>Open {collectionSlug === 'blocks' ? 'block' : 'page'} composer</a>
      ) : (
        <p>Save this page to open the composer.</p>
      )}
      <p>
        Save changes in this form before opening the composer. Saved sections go to Preview, then
        Live, from the bar at the top.
      </p>
    </div>
  )
}
