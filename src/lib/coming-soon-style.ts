// The look of the coming-soon page, shared with the global error page. It has no imports: the
// global error page is part of every page's browser code, and src/lib/coming-soon.ts brings the
// interface text in every language with it.
export const comingSoonStyle = {
  minHeight: '100vh',
  display: 'grid',
  placeContent: 'center',
  textAlign: 'center',
  padding: 32,
  background: '#fafafa',
  color: '#18181b',
  fontFamily: 'system-ui, sans-serif',
} as const
