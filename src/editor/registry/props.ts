import { z } from 'zod'
import { embedAllowed, safeLink } from '../../lib/urls'

// Building blocks for section props, shared by Design OS's sections and a site's own
// (src/site/sections). Pure TypeScript: no React, so the CMS config and CLI tools can load them.
export const text = z.string().max(10000)
export const short = z.string().max(300)
export const id = z.number().int().positive()
export const href = z.string().refine(safeLink, 'Use a safe internal link or https URL.')
export const optionalHref = z.string().refine((v) => v === '' || safeLink(v), 'Use a safe link.')
export const embedURL = z
  .string()
  .refine((v) => v === '' || embedAllowed(v), 'Use a supported embed link.')
// An image chosen from Media, with its alt text for this use.
export const mediaRef = z
  .object({ image: id.nullable(), alt: short, decorative: z.boolean() })
  .strict()
export const linkRef = z.object({ label: short, href: optionalHref }).strict()
// Records referenced by ID (never copied). Name the prop after the collection: `awardIds`.
export const idList = (max = 24) => z.array(id).max(max)
export const emptyMedia = { image: null, alt: '', decorative: false }
export const emptyLink = { label: '', href: '' }
