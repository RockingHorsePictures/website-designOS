import type { ReactNode } from 'react'
import { sectionMeta } from './registry/schema'

// Small outlines of each section for the composer's add panel. Each row is a line of equal-width
// cells: h heading, t text, i image, b button, c card, s figure, q quote, f form field, m map.
// They show a section's shape, not a design. Site sections can give a picture instead
// (`thumbnail` in their schema) or fall back to the default outline.
type Cell = 'h' | 't' | 'i' | 'b' | 'c' | 's' | 'q' | 'f' | 'm'
export const outlines: Record<string, string> = {
  Intro: 'h/t/t',
  CallToAction: 'h/t/b',
  SelectedProjects: 'h/ccc',
  Hero: 'h/t/bb/i',
  Text: 'h/t/t/t',
  TextMedia: 'hi/ti/ti',
  Media: 'i',
  Gallery: 'ii/ii',
  Video: 'h/m',
  Features: 'h/ccc',
  Stats: 'sss',
  Quotes: 'qq',
  Citation: 'q/t',
  Sources: 'h/t/t/t',
  Logos: 'iiii',
  FAQ: 'h/t/t/t',
  Services: 'h/ccc',
  Team: 'h/iiii',
  Contact: 'ht/tf/tf/tb',
  Steps: 'h/sss',
  KeyAnswer: 'h/t/t',
  Summary: 'h/t/t/t',
  Comparison: 'h/sss/sss/sss',
  Pricing: 'ccc',
  Posts: 'h/ccc',
  Form: 'h/f/f/b',
  Embed: 'h/m',
  GlobalBlock: 'h/t/i',
  Columns: 'cc',
}
const heights: Record<Cell, number> = { h: 5, t: 3, i: 14, b: 5, c: 16, s: 9, q: 12, f: 5, m: 18 }

export function SectionThumbnail({ type }: { type: string }) {
  const picture = (sectionMeta as Record<string, { thumbnail?: string }>)[type]?.thumbnail
  if (picture)
    // eslint-disable-next-line @next/next/no-img-element -- a small static picture from the site.
    return <img className="composer-thumb" src={picture} alt="" />
  const rows = (outlines[type] || 'h/t/t').split('/').map((row) => row.split('') as Cell[])
  const width = 64
  const gap = 3
  let y = 4
  const shapes: ReactNode[] = []
  rows.forEach((row, r) => {
    const height = Math.max(...row.map((cell) => heights[cell]))
    const cellWidth = (width - 8 - gap * (row.length - 1)) / row.length
    row.forEach((cell, c) => {
      const x = 4 + c * (cellWidth + gap)
      const w = cell === 'h' ? cellWidth * 0.7 : cell === 'b' ? Math.min(cellWidth, 16) : cellWidth
      const h = heights[cell]
      shapes.push(
        <rect
          key={`${r}-${c}`}
          x={x}
          y={y}
          width={w}
          height={h}
          rx={cell === 'b' ? 2.5 : 1.5}
          className={`composer-thumb-${cell}`}
        />,
      )
    })
    y += height + gap
  })
  return (
    <svg
      className="composer-thumb"
      viewBox={`0 0 ${width} ${Math.max(y + 1, 40)}`}
      aria-hidden="true"
      focusable="false"
    >
      {shapes}
    </svg>
  )
}

// One section in the add panel: its outline, name and what it is for.
export function SectionDrawerItem({ name }: { name: string }) {
  const meta = (sectionMeta as Record<string, { label: string; description: string }>)[name]
  return (
    <div className="composer-drawer-item">
      <SectionThumbnail type={name} />
      <span className="composer-drawer-text">
        <strong>{meta?.label || name}</strong>
        {meta?.description ? <span>{meta.description}</span> : null}
      </span>
    </div>
  )
}
