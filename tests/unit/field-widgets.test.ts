import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as widgets from '../../src/editor/registry/field-widgets'
import * as serverWidgets from '../../src/editor/registry/field-widgets.server'

// Public pages render a site section's fields on the server, where `#field-widgets` resolves to
// stand-ins that render nothing, so the composer's code stays out of visitors' downloads.
describe('the composer’s field widgets', () => {
  it('have a server stand-in for every widget, and nothing else', () => {
    expect(Object.keys(serverWidgets).sort()).toEqual(Object.keys(widgets).sort())
    for (const stand of Object.values(serverWidgets))
      expect((stand as unknown as () => null)()).toBeNull()
  })
  it('resolve through package.json: the stand-ins in server components, the widgets elsewhere', () => {
    const { imports } = JSON.parse(readFileSync('package.json', 'utf8'))
    expect(imports['#field-widgets']).toEqual({
      'react-server': './src/editor/registry/field-widgets.server.ts',
      default: './src/editor/registry/field-widgets.ts',
    })
    const fields = readFileSync('src/editor/registry/fields.tsx', 'utf8')
    expect(fields).toContain("from '#field-widgets'")
    expect(fields).not.toMatch(
      /from '\.\.\/(MediaPicker|FocalField|DateField|LinkPicker|MarkdownField)'/,
    )
  })
})
