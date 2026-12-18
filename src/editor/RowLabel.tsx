'use client'
import { useRowLabel } from '@payloadcms/ui'
import { rowText } from '../cms/row-labels'

// The label of a row in any list in the admin (src/cms/row-labels.ts): the row's own text where it
// has some (a link's label, a question, a title…), otherwise "Credit 2", "Image 1" and so on.
export function RowLabel({ singular = 'Item' }: { singular?: string }) {
  const { data, rowNumber } = useRowLabel<unknown>()
  return <span>{rowText(data) || `${singular} ${(rowNumber ?? 0) + 1}`}</span>
}
