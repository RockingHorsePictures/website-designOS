'use client'
import { useSyncExternalStore } from 'react'

// Whether the visitor asked their device for less motion (prefers-reduced-motion). Use it in a
// client component before starting any animation that CSS can't turn off by itself: a GSAP or
// Motion timeline, a 3D scene, smooth scrolling, a video that plays by itself. It follows the
// setting as it changes. On the server, and while the page hydrates, it answers true, so nothing
// starts moving before the setting is known.
const query = '(prefers-reduced-motion: reduce)'
const subscribe = (onChange: () => void) => {
  const list = window.matchMedia(query)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => true,
  )
}
