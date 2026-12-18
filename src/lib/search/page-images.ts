const idOf = (value: unknown) =>
  value && typeof value === 'object' ? (value as { id: unknown }).id : value

// The images a page shows as content: its lead image and its sections' images, but not those
// marked decorative or the phone versions of others.
export function pageImages(doc: Record<string, unknown>): number[] {
  const found = new Set<number>()
  const lead = idOf((doc.heroMedia as { image?: unknown } | null | undefined)?.image)
  if (typeof lead === 'number') found.add(lead)
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value && typeof value === 'object') {
      const v = value as Record<string, unknown>
      if ('image' in v && 'decorative' in v && typeof v.image === 'number' && !v.decorative)
        found.add(v.image)
      Object.values(v).forEach(visit)
    }
  }
  visit((doc.composition as { content?: unknown } | null | undefined)?.content)
  return [...found]
}
