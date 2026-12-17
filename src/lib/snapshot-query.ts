// Queries over a release snapshot's documents, as siteCMS().find answers them for Live and
// Preview (src/lib/site.ts). It supports the subset of Payload's query options the site needs and
// refuses everything else: silently ignoring a filter would show visitors documents that the
// caller meant to leave out.

const operators = [
  'equals',
  'not_equals',
  'in',
  'not_in',
  'exists',
  'greater_than',
  'greater_than_equal',
  'less_than',
  'less_than_equal',
  'contains',
] as const
type Operator = (typeof operators)[number]

// Options a snapshot read accepts. `draft`, `overrideAccess` and `user` matter only to the
// workspace and are ignored here: a release holds exactly what was released. `select` narrows
// database reads in the workspace; a release is already in memory, so its documents come whole
// (callers may get more fields than they asked for, never fewer).
export const snapshotFindOptions = new Set([
  'collection',
  'where',
  'limit',
  'page',
  'sort',
  'depth',
  'pagination',
  'select',
  'draft',
  'overrideAccess',
  'user',
])

export class UnsupportedQuery extends Error {
  constructor(message: string) {
    super(`siteCMS: ${message}`)
    this.name = 'UnsupportedQuery'
  }
}

const valueAt = (doc: Record<string, unknown>, path: string) =>
  path
    .split('.')
    .reduce<unknown>(
      (value, part) =>
        value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined,
      doc,
    )

// Relationship values may be stored as an ID or as a populated document.
const plain = (value: unknown) =>
  value && typeof value === 'object' && 'id' in value ? (value as { id: unknown }).id : value
const same = (a: unknown, b: unknown) => {
  const x = plain(a)
  const y = plain(b)
  return x === y || (x != null && y != null && String(x) === String(y) && typeof x !== 'object')
}
const compare = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true })

function test(value: unknown, operator: Operator, expected: unknown): boolean {
  const values = Array.isArray(value) ? value : [value]
  switch (operator) {
    case 'equals':
      return values.some((v) => same(v, expected))
    case 'not_equals':
      return !values.some((v) => same(v, expected))
    case 'in':
    case 'not_in': {
      if (!Array.isArray(expected)) throw new UnsupportedQuery(`"${operator}" needs a list.`)
      const found = values.some((v) => expected.some((e) => same(v, e)))
      return operator === 'in' ? found : !found
    }
    case 'exists': {
      const present = value !== undefined && value !== null && value !== ''
      return expected === true || expected === 'true' ? present : !present
    }
    case 'greater_than':
      return value != null && compare(value, expected) > 0
    case 'greater_than_equal':
      return value != null && compare(value, expected) >= 0
    case 'less_than':
      return value != null && compare(value, expected) < 0
    case 'less_than_equal':
      return value != null && compare(value, expected) <= 0
    case 'contains':
      return values.some((v) =>
        typeof v === 'string'
          ? v.toLowerCase().includes(String(expected).toLowerCase())
          : same(v, expected),
      )
  }
}

export function matches(doc: Record<string, unknown>, where: unknown = {}): boolean {
  if (!where || typeof where !== 'object' || Array.isArray(where))
    throw new UnsupportedQuery('`where` must be an object.')
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'and' || key === 'or') {
      if (!Array.isArray(condition)) throw new UnsupportedQuery(`"${key}" needs a list.`)
      return key === 'and'
        ? condition.every((part) => matches(doc, part))
        : condition.some((part) => matches(doc, part))
    }
    if (!condition || typeof condition !== 'object' || Array.isArray(condition))
      throw new UnsupportedQuery(`the condition on "${key}" must be an object of operators.`)
    const value = valueAt(doc, key)
    return Object.entries(condition).every(([operator, expected]) => {
      if (!(operators as readonly string[]).includes(operator))
        throw new UnsupportedQuery(`the "${operator}" operator (on "${key}") is not supported.`)
      return test(value, operator as Operator, expected)
    })
  })
}

// Sorts by one or more fields: "title", "-date" or "-date,title" (or a list of them).
export function sortBy(docs: Record<string, unknown>[], sort: unknown): Record<string, unknown>[] {
  const keys = Array.isArray(sort) ? sort : typeof sort === 'string' ? sort.split(',') : null
  if (!keys || keys.some((key) => typeof key !== 'string' || !key.trim()))
    throw new UnsupportedQuery('`sort` must be a field name or a list of them.')
  const order = (keys as string[]).map((key) => ({
    path: key.trim().replace(/^-/, ''),
    direction: key.trim().startsWith('-') ? -1 : 1,
  }))
  return [...docs].sort((a, b) => {
    for (const { path, direction } of order) {
      const difference = compare(valueAt(a, path), valueAt(b, path))
      if (difference) return difference * direction
    }
    return 0
  })
}

export function checkOptions(options: Record<string, unknown>) {
  for (const key of Object.keys(options))
    if (!snapshotFindOptions.has(key) && options[key] !== undefined)
      throw new UnsupportedQuery(`the "${key}" option is not supported for released content.`)
  for (const key of ['limit', 'page', 'depth'] as const)
    if (
      options[key] !== undefined &&
      !(Number.isInteger(options[key]) && (options[key] as number) >= 0)
    )
      throw new UnsupportedQuery(`\`${key}\` must be a whole number.`)
}

// One page of results, as Payload returns them. `pagination: false` or `limit: 0` returns every
// match (`limit` still caps it when pagination is off, as in Payload).
export function paginate<T>(
  docs: T[],
  options: { limit?: number; page?: number; pagination?: boolean },
) {
  const totalDocs = docs.length
  if (options.pagination === false || options.limit === 0) {
    const all = options.limit ? docs.slice(0, options.limit) : docs
    return {
      docs: all,
      totalDocs,
      limit: options.limit || totalDocs,
      page: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
      pagingCounter: 1,
      nextPage: null,
      prevPage: null,
    }
  }
  const limit = options.limit || 10
  const page = options.page || 1
  const totalPages = Math.max(1, Math.ceil(totalDocs / limit))
  return {
    docs: docs.slice((page - 1) * limit, page * limit),
    totalDocs,
    limit,
    page,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
    pagingCounter: (page - 1) * limit + 1,
    nextPage: page < totalPages ? page + 1 : null,
    prevPage: page > 1 ? page - 1 : null,
  }
}
