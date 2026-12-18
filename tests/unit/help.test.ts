import { describe, expect, it } from 'vitest'
import { helpFor, screenOf, tourSteps } from '../../src/lib/help'

describe('contextual help', () => {
  it('folds record IDs and new records into one screen', () => {
    expect(screenOf('/admin')).toBe('')
    expect(screenOf('/admin/collections/pages')).toBe('collections/pages')
    expect(screenOf('/admin/collections/pages/12')).toBe('collections/pages/:id')
    expect(screenOf('/admin/collections/pages/create')).toBe('collections/pages/:id')
    expect(screenOf('/admin/globals/theme/')).toBe('globals/theme')
    expect(screenOf('/admin/ai-changes')).toBe('ai-changes')
  })
  it('explains each main screen, and falls back for the rest', () => {
    expect(helpFor('/admin').title).toBe('Overview')
    expect(helpFor('/admin/collections/pages/4').title).toBe('Editing a page')
    expect(helpFor('/admin/collections/form-submissions').title).toBe('Enquiries')
    expect(helpFor('/admin/globals/navigation').title).toBe('Navigation')
    expect(helpFor('/admin/activity').title).toBe('Activity')
    expect(helpFor('/admin/collections/services/3').title).toBe('Editing a record')
    expect(helpFor('/admin/collections/services').title).toBe('A list')
    expect(helpFor('/admin/globals/something-new').title).toBe('Settings')
    for (const path of ['/admin', '/admin/collections/media', '/admin/unknown'])
      expect(helpFor(path).points.length).toBeGreaterThan(0)
  })
})

describe('the first sign-in tour', () => {
  const text = (role: string) =>
    tourSteps({ role })
      .map((step) => step.text)
      .join(' ')
  it('starts with a welcome and ends by pointing at Help', () => {
    const steps = tourSteps({ role: 'editor' })
    expect(steps[0].id).toBe('welcome')
    expect(steps.at(-1)?.id).toBe('help')
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length)
  })
  it('tells each role what they can do', () => {
    expect(text('editor')).toContain('Publish to Live puts exactly that version')
    expect(text('contributor')).toContain('An editor saves them to Preview')
    expect(text('reviewer')).toContain('editing is for editors and contributors')
    expect(text('reviewer')).not.toContain('Open page composer')
  })
})
