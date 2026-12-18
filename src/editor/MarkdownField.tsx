'use client'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { LinkDialog } from './LinkPicker'
import { block, wrap, type Edit } from './markdown-edit'

// Text with formatting. Stored as the small Markdown the site renders (src/lib/markdown.ts), so
// nothing changes underneath; the toolbar writes it for the editor. Links use the link picker.
const actions = [
  { key: 'bold', label: 'Bold', icon: 'B', run: (e: Edit) => wrap(e, '**', 'bold text') },
  { key: 'italic', label: 'Italic', icon: 'I', run: (e: Edit) => wrap(e, '*', 'italic text') },
  { key: 'link', label: 'Link', icon: 'Link' },
  {
    key: 'heading',
    label: 'Subheading',
    icon: 'H',
    run: (e: Edit) => block(e, () => '## ', /^#{2,3}\s+/),
  },
  {
    key: 'bullets',
    label: 'Bulleted list',
    icon: '•',
    run: (e: Edit) => block(e, () => '- ', /^[-*]\s+/),
  },
  {
    key: 'numbers',
    label: 'Numbered list',
    icon: '1.',
    run: (e: Edit) => block(e, (i) => `${i + 1}. `, /^\d+[.)]\s+/),
  },
  { key: 'quote', label: 'Quote', icon: '❝', run: (e: Edit) => block(e, () => '> ', /^>\s?/) },
] as const

export function MarkdownField({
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
  const ref = useRef<HTMLTextAreaElement>(null)
  const [linking, setLinking] = useState<Edit | null>(null)
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null)
  const text = value || ''
  // Puts the selection back where the change left it, once the new text is shown.
  useEffect(() => {
    if (!selection || !ref.current) return
    ref.current.focus()
    ref.current.setSelectionRange(selection.start, selection.end)
  }, [selection, text])
  const current = (): Edit => ({
    text,
    start: ref.current?.selectionStart ?? text.length,
    end: ref.current?.selectionEnd ?? text.length,
  })
  const apply = (next: Edit) => {
    onChange(next.text)
    setSelection({ start: next.start, end: next.end })
  }
  const act = (key: (typeof actions)[number]['key']) => {
    const action = actions.find((a) => a.key === key)!
    if ('run' in action) apply(action.run(current()))
    else setLinking(current())
  }
  const shortcuts = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return
    const key = { b: 'bold', i: 'italic', k: 'link' }[event.key.toLowerCase()] as
      | 'bold'
      | 'italic'
      | 'link'
      | undefined
    if (!key) return
    event.preventDefault()
    act(key)
  }
  return (
    <div className="dos-md-field">
      <label htmlFor={id} className="dos-link-label">
        {label}
      </label>
      {!readOnly && (
        <div className="dos-md-toolbar" role="toolbar" aria-label={`Format ${label}`}>
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              aria-label={action.label}
              title={action.label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => act(action.key)}
              className={`dos-md-${action.key}`}
            >
              {action.icon}
            </button>
          ))}
        </div>
      )}
      <textarea
        id={id}
        ref={ref}
        value={text}
        readOnly={readOnly}
        rows={6}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={shortcuts}
      />
      <p className="dos-link-hint">Leave a blank line between paragraphs.</p>
      {linking && (
        <LinkDialog
          onClose={() => setLinking(null)}
          onChoose={(href) => {
            const words = linking.text.slice(linking.start, linking.end) || 'link text'
            const inserted = `[${words}](${href})`
            setLinking(null)
            apply({
              text:
                linking.text.slice(0, linking.start) + inserted + linking.text.slice(linking.end),
              start: linking.start + 1,
              end: linking.start + 1 + words.length,
            })
          }}
        />
      )}
    </div>
  )
}
