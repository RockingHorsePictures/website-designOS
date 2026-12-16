'use client'
import {
  FormSubmit,
  useConfig,
  useDocumentInfo,
  useEditDepth,
  useForm,
  useFormModified,
  useHotkey,
  useLocale,
  useOperation,
} from '@payloadcms/ui'
import { formatAdminURL } from 'payload/shared'
import { useCallback, useRef } from 'react'

// The one Save for pages, posts, case studies and services. It makes the edit the record's
// current version in every language. Nothing becomes public here. The whole site goes to Preview,
// then Live, from Overview. Payload's separate Save draft, Publish, Unpublish and Schedule publish
// controls are hidden. The site never used them: releases read the latest saved version, and
// per-record scheduling never ran on hosted sites.
export function SaveButton() {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const {
    id,
    collectionSlug,
    globalSlug,
    hasPublishedDoc,
    unpublishedVersionCount,
    setHasPublishedDoc,
    setMostRecentVersionIsAutosaved,
    setUnpublishedVersionCount,
    uploadStatus,
  } = useDocumentInfo()
  const { submit } = useForm()
  const modified = useFormModified()
  const { code: locale } = useLocale()
  const editDepth = useEditDepth()
  const operation = useOperation()
  const ref = useRef<HTMLButtonElement>(null)
  // A newer version saved elsewhere (by the composer or AI) can be saved as current unchanged.
  const disabled =
    uploadStatus === 'uploading' ||
    (operation === 'update' && !modified && unpublishedVersionCount === 0 && hasPublishedDoc)
  const save = useCallback(async () => {
    if (disabled) return
    const target: `/${string}` = globalSlug
      ? `/globals/${globalSlug}`
      : `/${collectionSlug}${id ? `/${id}` : ''}`
    const action = formatAdminURL({
      apiRoute: api,
      path: `${target}?depth=0&locale=${encodeURIComponent(locale)}`,
    })
    const result = await submit({ action, overrides: { _status: 'published' } })
    if (result) {
      setUnpublishedVersionCount(0)
      setMostRecentVersionIsAutosaved(false)
      setHasPublishedDoc(true)
    }
  }, [
    disabled,
    globalSlug,
    collectionSlug,
    id,
    api,
    locale,
    submit,
    setUnpublishedVersionCount,
    setMostRecentVersionIsAutosaved,
    setHasPublishedDoc,
  ])
  useHotkey({ cmdCtrlKey: true, editDepth, keyCodes: ['s'] }, (event) => {
    event.preventDefault()
    event.stopPropagation()
    ref.current?.click()
  })
  return (
    <FormSubmit
      buttonId="action-save"
      disabled={disabled}
      onClick={() => void save()}
      ref={ref}
      size="medium"
      type="button"
    >
      Save
    </FormSubmit>
  )
}

// Stands in for the Payload controls the one Save replaces.
export function Hidden() {
  return null
}
