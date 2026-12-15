// A same-site path to return to after signing in: never another site ("//evil.example",
// "/\evil.example") or a URL scheme.
export function safeReturnPath(value: unknown, fallback = '/admin') {
  const path = Array.isArray(value) ? value[0] : value
  if (typeof path !== 'string' || !path.startsWith('/')) return fallback
  if (path.startsWith('//') || path.startsWith('/\\') || /[\u0000-\u001f]/.test(path))
    return fallback
  return path
}
