import type { CollectionBeforeChangeHook } from 'payload'
import { aiProvider } from '../../lib/ai/runtime'
import { reserveAICall } from '../../lib/ai/budget'
import { isAI } from '../access'

export const altSources = ['manual', 'ai-draft', 'decorative', 'needs-review'] as const

// Where an image description came from, decided here rather than by what a client sends:
// - `manual`: written or confirmed by a person;
// - `ai-draft`: written by AI (the automatic description, or the AI connection), for a person to
//   check;
// - `needs-review`: no description yet;
// - `decorative`: deliberately empty.
// AI accounts can never mark a description as a person's.
export const mediaDescription: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const sent = data.altSource
  data.altSource =
    originalDoc?.altSource && originalDoc.altSource !== 'decorative'
      ? originalDoc.altSource
      : 'needs-review'
  // An imported record keeps the source it was exported with.
  if (req.context.designosImport && altSources.includes(sent) && !isAI(req.user)) {
    data.altSource = sent
    return data
  }
  if (data.decorative ?? originalDoc?.decorative) {
    data.alt = ''
    data.altSource = 'decorative'
    return data
  }
  if (data.alt === '') {
    data.altSource = 'needs-review'
    return data
  }
  const changed = Boolean(data.alt) && data.alt !== originalDoc?.alt
  if (isAI(req.user)) {
    if (changed) data.altSource = 'ai-draft'
    return data
  }
  if (changed) {
    data.altSource = req.context.aiSuggestion ? 'ai-draft' : 'manual'
    return data
  }
  // A person confirms an AI-written description as it is (Confirm description on the image).
  // (`ai-draft` always has a description: clearing it makes it `needs-review`.)
  if (sent === 'manual' && originalDoc?.altSource === 'ai-draft') {
    data.altSource = 'manual'
    return data
  }
  if (data.altSource === 'manual' && !req.context.regenerateAlt) return data
  if (req.file && !data.alt && !req.context.skipAI) {
    data.altSource = 'needs-review'
    try {
      if (!(await reserveAICall(req.payload))) return data
      if (req.file.data.length > 8_000_000) return data
      // Uploads remain successful even when the provider is unavailable.
      const result = await aiProvider().suggestAltText({
        image: { base64: req.file.data.toString('base64'), mimeType: req.file.mimetype },
        context: data.context || data.caption || '',
        approvedFacts: [],
      })
      if (result.text) {
        data.alt = result.text
        data.altSource = 'ai-draft'
      }
    } catch {
      req.payload.logger.warn(
        'Automatic image description unavailable; manual description is available.',
      )
    }
  }
  return data
}
