// The app's routes as addresses, and which one serves an address, for the coverage report
// (scripts/coverage-report.ts). Next prefers a static segment to a dynamic one, and either to a
// catch-all; so does this.
export type Route = { name: string; pattern: RegExp; rank: number[] }

// From the keys of .next/app-path-routes-manifest.json: `/(site)/site/[locale]/page` is the
// route `/site/[locale]`.
export function appRoutes(keys: string[]): Route[] {
  return keys
    .map((key) =>
      key
        .replace(/\/\([^)]+\)/g, '')
        .replace(/\/(page|route)$/, '')
        .replace(/^$/, '/'),
    )
    .filter((name, index, list) => list.indexOf(name) === index)
    .map((name) => {
      const segments = name.split('/').filter(Boolean)
      const rank = segments.map((s) =>
        s.startsWith('[[...') ? 0 : s.startsWith('[...') ? 1 : s.startsWith('[') ? 2 : 3,
      )
      const source = segments
        .map((s) =>
          s.startsWith('[[...')
            ? '(?:/.+)?'
            : s.startsWith('[...')
              ? '/.+'
              : s.startsWith('[')
                ? '/[^/]+'
                : `/${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
        )
        .join('')
      return { name, pattern: new RegExp(`^${source || '/'}$`), rank }
    })
}

export function matchRoute(routes: Route[], address: string) {
  const clean = address.length > 1 ? address.replace(/\/+$/, '') : address
  const matches = routes.filter((r) => r.pattern.test(clean))
  matches.sort((a, b) => {
    for (let i = 0; i < Math.max(a.rank.length, b.rank.length); i++) {
      const d = (b.rank[i] ?? -1) - (a.rank[i] ?? -1)
      if (d) return d
    }
    return 0
  })
  return matches[0]?.name ?? null
}
