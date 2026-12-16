// CI: every migration is expand-only, or declares itself destructive with a reason
// (src/lib/migration-safety.ts).
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { declaresDestructive, destructiveStatements } from '../src/lib/migration-safety.mjs'

const dir = path.join(process.cwd(), 'src', 'migrations')
let failed = 0
for (const file of readdirSync(dir).filter((f) => /^\d{8}_\d{6}_.+\.ts$/.test(f))) {
  const source = readFileSync(path.join(dir, file), 'utf8')
  const findings = destructiveStatements(source)
  if (!findings.length || declaresDestructive(source)) continue
  failed++
  console.error(`\n${file} is not expand-only:`)
  for (const f of findings.slice(0, 5))
    console.error(`  - ${f.problem}: ${f.statement.slice(0, 140)}`)
  if (findings.length > 5) console.error(`  - and ${findings.length - 5} more`)
}
if (failed) {
  console.error(
    `\n${failed} migration(s) drop, rename, retype or delete. Split the change so the old code keeps working (add first, remove in a later release), or export const destructive = { reason: '…' } so updates hold it for a backup.`,
  )
  process.exit(1)
}
console.log('Migrations are expand-only (or declare themselves destructive).')
