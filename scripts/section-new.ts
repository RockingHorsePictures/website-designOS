// Creates a site section ready to edit:
//   npm run section:new -- <Type> [--label "Label"] [--category Text] [--description "…"] [--island]
// --island adds an interactive part whose code loads only when the section nears the screen.
// See docs/SECTIONS.md, "A site's own sections".
import { execFileSync } from 'node:child_process'
import { sectionSchemas } from '../src/editor/registry/schema'
import { scaffoldSection, sectionCategories, type ScaffoldOptions } from './section-scaffold'

const args = process.argv.slice(2)
const flag = (name: string) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? args[at + 1] : undefined
}
const type = args.find((arg, i) => !arg.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!type) {
  console.error(
    `Use: npm run section:new -- <Type> [--label "Label"] [--category ${sectionCategories.join('|')}] [--description "…"] [--island]`,
  )
  process.exit(1)
}
try {
  const written = scaffoldSection(
    process.cwd(),
    {
      type,
      label: flag('label'),
      category: flag('category') as ScaffoldOptions['category'],
      description: flag('description'),
      island: args.includes('--island'),
    },
    new Set(Object.keys(sectionSchemas)),
  )
  execFileSync(
    process.execPath,
    ['node_modules/prettier/bin/prettier.cjs', '--write', ...written],
    {
      stdio: 'ignore',
    },
  )
  console.log(`Created ${type}:\n${written.map((file) => `  ${file}`).join('\n')}`)
  console.log(
    `\nNext: shape its props (schema.ts), fields and renderer (index.tsx) and styles, then run\n  npx vitest run src/site/sections/${type}\nIt is in the composer's add panel under ${flag('category') ?? 'Text'}.`,
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
