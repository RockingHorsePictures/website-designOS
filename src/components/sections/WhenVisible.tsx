'use client'
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'

// A client island that waits for the screen. Shows `fallback` (rendered on the server, so the
// page is complete without JavaScript and doesn't shift) until the box comes within `margin` of
// the screen, then renders `children`: usually a React.lazy component, whose code is fetched only
// then, and only on pages that show it. The fallback stays until that code has arrived.
//
//   'use client'
//   const Carousel = lazy(() => import('./Carousel'))
//   export const CarouselIsland = ({ children }: { children: ReactNode }) => (
//     <WhenVisible fallback={children}><Carousel>{children}</Carousel></WhenVisible>
//   )
export function WhenVisible({
  children,
  fallback,
  margin = '200px',
}: {
  children: ReactNode
  fallback: ReactNode
  margin?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const element = box.current
    if (!element || near) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        setNear(true)
      },
      { rootMargin: margin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [near, margin])
  return (
    <div ref={box} className="island" data-island={near ? 'loaded' : 'waiting'}>
      {near ? <Suspense fallback={fallback}>{children}</Suspense> : fallback}
    </div>
  )
}
