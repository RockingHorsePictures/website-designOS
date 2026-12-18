// The kinds of fix Optimise makes and their names, for the Overview panel (src/editor/Optimise.tsx)
// without the planning code in src/lib/optimise.ts.
export const optimiseKinds = ['alt', 'description', 'title', 'faq', 'links'] as const
export type OptimiseKind = (typeof optimiseKinds)[number]
export const optimiseLabels: Record<OptimiseKind, { one: string; many: string }> = {
  alt: { one: 'image description', many: 'image descriptions' },
  description: { one: 'search description', many: 'search descriptions' },
  title: { one: 'search title', many: 'search titles' },
  faq: { one: 'FAQ answer', many: 'FAQ answers' },
  links: { one: 'set of related links', many: 'sets of related links' },
}
