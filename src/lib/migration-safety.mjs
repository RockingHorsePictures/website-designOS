// Migrations must be expand-only: while a deployment is building and migrating, the code still live
// runs against the new schema, and a deploy that fails after migrating leaves that code in place.
// So a migration may add tables, columns (nullable, or with a default), types, values and indexes,
// and copy data, but not drop, rename or retype anything, make a column required, or delete rows.
// A migration that has to do one of those exports `destructive` with the reason; it is then held
// for a backup and an explicit go-ahead (see scripts/vercel-build.mjs and the update PR).

/** @typedef {{ statement: string, problem: string }} Finding */

/** @type {[RegExp, string][]} */
const rules = [
  [/\bDROP\s+(TABLE|COLUMN|TYPE|SCHEMA|VIEW|MATERIALIZED\s+VIEW)\b/, 'drops a $1'],
  [/\bRENAME\b/, 'renames something'],
  [/\bALTER\s+COLUMN\s+\S+\s+(SET\s+DATA\s+)?TYPE\b/, 'changes a column type'],
  [/\bALTER\s+COLUMN\s+\S+\s+SET\s+NOT\s+NULL\b/, 'makes a column required'],
  [/^\s*(DELETE\s+FROM|TRUNCATE)\b/, 'deletes rows'],
]

// The body of a migration's `up` function (everything before `down`).
/** @param {string} source */
export function upSource(source) {
  const start = source.search(/export\s+async\s+function\s+up\b/)
  if (start < 0) return ''
  const end = source.search(/export\s+async\s+function\s+down\b/)
  return source.slice(start, end > start ? end : undefined)
}

// Statements in `up` that are not expand-only.
/** @param {string} source @returns {Finding[]} */
export function destructiveStatements(source) {
  /** @type {Finding[]} */
  const findings = []
  for (const raw of upSource(source).split(';')) {
    const statement = raw
      .replace(/--[^\n]*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const upper = statement.toUpperCase()
    for (const [pattern, problem] of rules) {
      const match = pattern.exec(upper)
      if (match) {
        findings.push({ statement, problem: problem.replace('$1', (match[1] || '').toLowerCase()) })
        break
      }
    }
    if (
      /\bADD\s+COLUMN\b/.test(upper) &&
      /\bNOT\s+NULL\b/.test(upper) &&
      !/\bDEFAULT\b/.test(upper)
    )
      findings.push({ statement, problem: 'adds a required column without a default' })
  }
  return findings
}

// Whether a migration file declares itself destructive (`export const destructive = { reason }`).
/** @param {string} source */
export function declaresDestructive(source) {
  return /export\s+const\s+destructive\s*(:\s*\w+\s*)?=\s*\{[^}]*\breason\s*:/.test(source)
}
