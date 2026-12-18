// Writes src/design-system/builtin-fonts.json from the pinned Fontsource packages: each built-in
// family's faces (one file per style and script subset), the file to preload and metric-matched
// fallback figures. `--check` fails when the committed file is out of date (after a package
// update, run `npm run generate:fonts`). scripts/copy-fonts.mjs copies the files to public/_fonts.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fallbackMetrics } from '../src/lib/font-metrics'

// Keys match fontCatalog in src/design-system/typography.ts.
const families = {
  inter: { package: '@fontsource-variable/inter', serif: false },
  'source-sans-3': { package: '@fontsource-variable/source-sans-3', serif: false },
  lora: { package: '@fontsource-variable/lora', serif: true },
}

const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'src/design-system/builtin-fonts.json')
const property = (block: string, name: string) =>
  block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim() ?? ''

const manifest = Object.fromEntries(
  Object.entries(families).map(([key, family]) => {
    const dir = path.join(root, 'node_modules', family.package)
    const version = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).version
    const faces = ['wght.css', 'wght-italic.css'].flatMap((sheet) =>
      [...readFileSync(path.join(dir, sheet), 'utf8').matchAll(/@font-face\s*{([^}]*)}/g)].map(
        ([, block]) => ({
          style: property(block, 'font-style'),
          weight: property(block, 'font-weight'),
          file: block.match(/url\(\.\/files\/([^)]+\.woff2)\)/)![1],
          unicodeRange: property(block, 'unicode-range'),
        }),
      ),
    )
    const name = property(readFileSync(path.join(dir, 'wght.css'), 'utf8'), 'font-family')
    const preload = faces.find((f) => f.style === 'normal' && /-latin-wght-/.test(f.file))!.file
    const fallback = fallbackMetrics(readFileSync(path.join(dir, 'files', preload)), family.serif)
    if (!fallback) throw new Error(`Could not measure ${preload}.`)
    return [
      key,
      {
        package: family.package,
        version,
        family: name.replace(/^'|'$/g, ''),
        directory: `${key}-${version}`,
        preload,
        fallback,
        faces,
      },
    ]
  }),
)

const text = `${JSON.stringify(manifest, null, 2)}\n`
if (process.argv.includes('--check')) {
  const current = readFileSync(output, 'utf8').replace(/\r\n/g, '\n')
  if (current !== text) {
    console.error('src/design-system/builtin-fonts.json is out of date: run npm run generate:fonts')
    process.exit(1)
  }
  console.log('Built-in fonts are up to date.')
} else writeFileSync(output, text)
