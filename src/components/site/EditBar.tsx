'use client'
import { useEffect, useState } from 'react'
import { PreviewComments } from './PreviewComments'

// For people signed in to the admin: a small bar on the public site, Preview included, linking
// to where this page is edited (src/app/api/publication/edit-link). The admin leaves a mark in
// this browser, so visitors who never sign in make no request; anyone else is refused (401),
// which clears the mark.
export const editorMark = 'designos-editor'

export function EditBar() {
  const [link, setLink] = useState<{
    edit: string | null
    composer: string | null
    title: string | null
    preview: boolean
  } | null>(null)
  useEffect(() => {
    let mark: string | null = null
    try {
      mark = localStorage.getItem(editorMark)
    } catch {}
    if (!mark) return
    const controller = new AbortController()
    fetch(`/api/publication/edit-link?${new URLSearchParams({ path: location.pathname })}`, {
      signal: controller.signal,
      credentials: 'same-origin',
    })
      .then(async (response) => {
        if (response.status === 401) {
          try {
            localStorage.removeItem(editorMark)
          } catch {}
          return
        }
        if (response.ok) {
          const value = await response.json()
          // Comments are for the Preview (src/lib/preview-comments.ts).
          if (!value.codePreview)
            setLink({ ...value, preview: /^\/preview(\/|$)/.test(location.pathname) })
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  if (!link) return null
  return (
    <nav className="dos-edit-bar" aria-label="Edit this site">
      <span>You’re signed in.</span>
      {link.edit ? (
        <>
          <a href={link.edit}>Edit this page</a>
          {link.composer && <a href={link.composer}>Open in composer</a>}
        </>
      ) : null}
      {link.preview && <PreviewComments />}
      <a href="/admin">Admin</a>
    </nav>
  )
}
