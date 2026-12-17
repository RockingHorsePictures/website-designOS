'use client'
import { fieldElementId } from '../lib/page-score'

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
const find = (path: string) =>
  document.getElementById(fieldElementId(path)) ??
  document.querySelector<HTMLElement>(`[name="${CSS.escape(path)}"]`)

// Brings a field on the edit screen into view and focuses it, opening the tab it is on. Payload
// renders only the open tab, so each tab is tried in turn. Returns whether the field was found.
export async function goToField(path: string): Promise<boolean> {
  let element = find(path)
  if (!element) {
    const start = document.querySelector<HTMLButtonElement>('.tabs-field__tab-button--active')
    for (const tab of document.querySelectorAll<HTMLButtonElement>('.tabs-field__tab-button')) {
      tab.click()
      for (let i = 0; i < 10 && !(element = find(path)); i++) await frame()
      if (element) break
    }
    if (!element) start?.click()
  }
  if (!element) return false
  element.scrollIntoView({ block: 'center', behavior: 'smooth' })
  const control = element.matches('input, textarea, select, button, [contenteditable="true"]')
    ? element
    : element.querySelector<HTMLElement>(
        'input:not([type="hidden"]), textarea, select, [contenteditable="true"], button',
      )
  control?.focus({ preventScroll: true })
  return true
}
