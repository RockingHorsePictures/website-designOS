// Copies the built-in families' font files (src/design-system/builtin-fonts.json) into
// public/_fonts/<family>-<version>/, where pages load them (src/design-system/typography.ts).
// Runs before every build and dev server; the folder is not committed.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const manifest = JSON.parse(
  readFileSync(path.join(root, 'src/design-system/builtin-fonts.json'), 'utf8'),
)
const target = path.join(root, 'public/_fonts')
mkdirSync(target, { recursive: true })
const wanted = new Set(Object.values(manifest).map((family) => family.directory))
// Folders for older package versions go.
for (const entry of readdirSync(target))
  if (!wanted.has(entry)) rmSync(path.join(target, entry), { recursive: true, force: true })
for (const family of Object.values(manifest)) {
  const from = path.join(root, 'node_modules', family.package, 'files')
  const to = path.join(target, family.directory)
  mkdirSync(to, { recursive: true })
  for (const { file } of family.faces) {
    if (!existsSync(path.join(to, file))) copyFileSync(path.join(from, file), path.join(to, file))
  }
}
