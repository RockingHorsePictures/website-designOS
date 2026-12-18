// Writes a new site section (npm run section:new): its stored shape with an example, composer
// fields and renderer, a CSS module, a test, optionally an island that loads its interactive code
// only when it nears the screen, and its entries in the two registries under src/site/sections.
// Every file it writes is the site's own, so later Design OS updates never touch them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const sectionCategories = ['Layout', 'Text', 'Media', 'Records', 'Proof', 'Actions'] as const
export type ScaffoldOptions = {
  type: string
  label?: string
  category?: (typeof sectionCategories)[number]
  description?: string
  island?: boolean
}

// "ProcessTimeline" → "Process timeline", "processTimeline", "process-timeline".
export const words = (type: string) => type.split(/(?<=[a-z0-9])(?=[A-Z])/)
export const labelOf = (type: string) =>
  words(type)
    .map((w, i) => (i ? w.toLowerCase() : w))
    .join(' ')
const camelOf = (type: string) => type[0].toLowerCase() + type.slice(1)

// Adds `entry` to the array `declaration` holds, and an import for it, in a registry file.
export function register(source: string, declaration: string, entry: string, importLine: string) {
  const start = source.indexOf(declaration)
  if (start < 0) throw new Error(`Couldn't find "${declaration}".`)
  const open = start + declaration.length - 1
  let depth = 0
  let close = -1
  for (let i = open; i < source.length; i++) {
    if (source[i] === '[') depth++
    else if (source[i] === ']' && --depth === 0) {
      close = i
      break
    }
  }
  if (close < 0) throw new Error(`"${declaration}" has no closing bracket.`)
  const inside = source
    .slice(open + 1, close)
    .trim()
    .replace(/,$/, '')
  const list = `[${inside ? `${inside}, ` : ''}${entry}]`
  const withEntry = source.slice(0, open) + list + source.slice(close + 1)
  // After the last import, so the file stays in its usual order.
  const imports = [...withEntry.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"]\n?/gm)]
  const at = imports.length ? imports.at(-1)!.index! + imports.at(-1)![0].length : 0
  const line = `${importLine}\n`
  return at ? withEntry.slice(0, at) + line + withEntry.slice(at) : line + withEntry
}

export function scaffoldSection(root: string, options: ScaffoldOptions, taken: Set<string>) {
  const { type, island = false } = options
  if (!/^[A-Z][A-Za-z0-9]*$/.test(type))
    throw new Error('The section type must be PascalCase letters and digits, such as Awards.')
  if (taken.has(type)) throw new Error(`A section called ${type} already exists.`)
  const category = options.category ?? 'Text'
  if (!sectionCategories.includes(category))
    throw new Error(`The category must be one of ${sectionCategories.join(', ')}.`)
  const label = options.label?.trim() || labelOf(type)
  const description = options.description?.trim() || `${label}.`
  const camel = camelOf(type)
  const base = path.join(root, 'src', 'site', 'sections')
  const folder = path.join(base, type)
  if (existsSync(folder)) throw new Error(`src/site/sections/${type} already exists.`)
  const registries = {
    schemas: path.join(base, 'schemas.ts'),
    index: path.join(base, 'index.ts'),
  }
  for (const file of Object.values(registries))
    if (!existsSync(file)) throw new Error(`${path.relative(root, file)} is missing.`)
  // Both registries are edited in memory first, so a problem leaves nothing half done.
  const schemas = register(
    readFileSync(registries.schemas, 'utf8').replace(/\r\n/g, '\n'),
    'export const siteSectionSchemas: SiteSectionSchema[] = [',
    `${camel}Schema`,
    `import { ${camel}Schema } from './${type}/schema'`,
  )
  const index = register(
    readFileSync(registries.index, 'utf8').replace(/\r\n/g, '\n'),
    'export const siteSections: SiteSection[] = [',
    type,
    `import { ${type} } from './${type}'`,
  )
  const json = JSON.stringify
  const files: Record<string, string> = {
    'schema.ts': `import { defineSectionSchema, short, text } from '../../../editor/registry/define'

// ${label}: what pages store for this section. Keep this file pure (no React, CSS or server
// code), because the CMS configuration and command-line tools load it. Name record references
// after their collection (\`awardIds\` for \`awards\`). To change a prop once pages use it, see
// docs/SECTIONS.md, "Changing a section's props".
export const ${camel}Schema = defineSectionSchema({
  type: ${json(type)},
  version: 1,
  label: ${json(label)},
  category: ${json(category)},
  description: ${json(description)},
  schema: { heading: short, body: text },
  // Starting values: empty, never copy.
  defaults: { heading: '', body: '' },
  // Sample content for tests and AI tools; never shown to visitors.
  example: { heading: 'Example heading', body: 'An example paragraph, with **bold** text.' },
})
`,
    'index.tsx': `import { defineSection } from '../../../editor/registry/define-section'
import { body } from '../../../editor/registry/fields'
import { Markdown } from '../../../components/sections/Markdown'
${island ? `import { ${type}Island } from './Island'\n` : ''}import styles from './${type}.module.css'
import { ${camel}Schema } from './schema'

// ${label}: composer fields and renderer. The renderer runs in the composer (browser) and on the
// public site (server), so keep server-only code out of it. To show records, add
// \`load: async ({ find }) => …\` and read \`data\` in render (docs/SECTIONS.md).
export const ${type} = defineSection({
  ...${camel}Schema,
  fields: () => ({
    heading: { type: 'text', label: 'Heading' },
    body: body('Text'),
  }),
  render: ({ props }) => {
    const content = (
      <section className={styles.section}>
        {props.heading.trim() && <h2 className={styles.heading}>{props.heading}</h2>}
        {props.body && <Markdown source={props.body} />}
      </section>
    )
    return ${island ? `<${type}Island>{content}</${type}Island>` : 'content'}
  },
})
`,
    [`${type}.module.css`]: `/* ${label}. Use the theme's tokens (var(--color-*)) so editors' choices still apply. */
.section {
  display: grid;
  gap: 1rem;
}
.heading {
  margin: 0;
}
`,
    [`${type}.test.ts`]: `import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { emptySectionData } from '../../../components/sections'
import { z } from '../../../editor/registry/define'
import { sectionSchemas } from '../../../editor/registry/schema'
import { contractFixture } from '../../../editor/registry/fixture'
import { ${type} } from '.'
import { ${camel}Schema } from './schema'

const render = (props: unknown) =>
  renderToStaticMarkup(
    ${type}.render({
      props: props as never,
      data: undefined as never,
      ctx: { data: emptySectionData, headingLevel: 2 },
    }) as ReactElement,
  )

describe('${type} section', () => {
  it('is registered, and its example fits its rules', () => {
    expect(${json(type)} in sectionSchemas).toBe(true)
    expect(z.object(${camel}Schema.schema).strict().safeParse(${camel}Schema.example).success).toBe(true)
  })
  it('renders its example, and nothing empty from its defaults', () => {
    expect(render(${camel}Schema.example)).toContain('Example heading')
    expect(render(${camel}Schema.defaults)).not.toContain('<h2')
  })
  // Its example, and any \`variants\`, are on the contract fixture page (tests/contract/contract.spec.ts).
  it('is on the contract fixture page', () => {
    const fixture = contractFixture({ image: 1, form: 1, block: 1 })
    expect(fixture.content.map((s): string => s.type)).toContain(${json(type)})
  })
})
`,
  }
  if (island) {
    files['Island.tsx'] = `'use client'
import { lazy, type ReactNode } from 'react'
import { WhenVisible } from '../../../components/sections/WhenVisible'

// ${label}'s interactive part loads only when the section comes near the screen, and only on
// pages that show it. Until then (and without JavaScript) visitors see the server-rendered
// content passed as children.
const Interactive = lazy(() => import('./Interactive'))
export function ${type}Island({ children }: { children: ReactNode }) {
  return (
    <WhenVisible fallback={children}>
      <Interactive>{children}</Interactive>
    </WhenVisible>
  )
}
`
    files['Interactive.tsx'] = `'use client'
import { useEffect, useRef, type ReactNode } from 'react'

// ${label}'s interactive behaviour, loaded on demand by ./Island.tsx. Put large libraries here
// (import them in this file only), and respect prefers-reduced-motion. Pass it any props it needs
// as JSON-safe values from the renderer.
export default function Interactive({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.setAttribute('data-ready', '')
  }, [])
  return <div ref={box}>{children}</div>
}
`
  }
  mkdirSync(folder, { recursive: true })
  const written: string[] = []
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(path.join(folder, name), content)
    written.push(path.join('src', 'site', 'sections', type, name))
  }
  writeFileSync(registries.schemas, schemas)
  writeFileSync(registries.index, index)
  written.push('src/site/sections/schemas.ts', 'src/site/sections/index.ts')
  return written.map((file) => file.replace(/\\/g, '/'))
}
