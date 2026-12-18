// npm run check:schema: the collections and globals in the code match the newest schema snapshot
// in src/migrations, so the next migration a site generates holds only its own change. Fails, and
// prints what is missing, when `payload migrate:create` would write a migration. Changes nothing:
// a migration it had to generate to find out is removed again. Needs the database in DATABASE_URL
// (Payload connects while it loads its config), which it doesn't change.
import { execSync } from 'node:child_process'
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const dir = path.resolve('src/migrations')
const index = path.join(dir, 'index.ts')
const files = () => new Set(readdirSync(dir))
const before = files()
const indexText = readFileSync(index)
// A fixed command string: npx is a .cmd script on Windows, which needs a shell.
execSync('npx payload migrate:create schema_check --skip-empty', { stdio: 'pipe', input: '' })
const added = [...files()].filter((name) => !before.has(name))
if (!added.length) {
  console.log('The schema matches the newest snapshot in src/migrations.')
  process.exit(0)
}
const migration = added.find((name) => name.endsWith('.ts'))
const sql = migration ? readFileSync(path.join(dir, migration), 'utf8') : ''
for (const name of added) rmSync(path.join(dir, name))
writeFileSync(index, indexText)
console.error(
  `The code's schema differs from the newest snapshot in src/migrations. Create a migration for the change (npm run payload -- migrate:create <name>); when the database already has it (a hand-written migration), make its statements idempotent and keep the snapshot. It would contain:\n\n${sql}`,
)
process.exit(1)
