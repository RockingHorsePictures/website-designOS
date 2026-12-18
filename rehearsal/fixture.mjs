// The upgrade rehearsal's fixture, applied to a site made from an earlier release the way its
// developer would have built it then: Design OS's own files edited (before 1.0 there was no
// src/site/ to put bespoke code in), the site's own files added, and a migration generated with
// the release's own Payload.
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const files = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture', 'site')

// Each insertion goes next to a line that every release since v0.4.0 has exactly once, at a spot
// no release has changed since. Two insertions at one spot conflict in any three-way merge: v0.6.0
// added an import straight after the Blocks import, so an Awards import there could never merge.
export const coreEdits = [
  {
    file: 'payload.config.ts',
    after: "import { Posts, Categories } from './src/cms/collections/Blog'\n",
    insert: "import { Awards } from './src/cms/collections/Awards'\n",
  },
  { file: 'payload.config.ts', after: '    Clients,\n', insert: '    Awards,\n' },
  {
    file: 'src/editor/registry/schema.ts',
    before: "  Intro: section('Intro', ",
    insert:
      "  Awards: section('Awards', {\n    heading: z.string().max(300),\n    awardIds: z.array(z.number().int().positive()).max(24),\n  }),\n",
  },
  {
    file: 'src/editor/registry/schema.ts',
    before: "  Intro: {\n    label: 'Introduction',\n",
    insert:
      "  Awards: {\n    label: 'Awards',\n    category: 'Proof',\n    description: 'Awards the company has won, from the Awards collection.',\n    defaults: { heading: '', awardIds: [] },\n  },\n",
  },
  {
    file: 'src/editor/registry/config.tsx',
    before: '    Intro: {\n',
    insert:
      "    Awards: {\n      heading: { type: 'text', label: 'Heading' },\n      // Chosen by ID for now: the composer's record pickers only know Design OS's collections.\n      awardIds: { type: 'custom', label: 'Awards', render: () => <></> },\n    },\n",
  },
  {
    file: 'src/components/sections/index.tsx',
    after: "import { SiteLink as Link } from '@/components/site/SiteLink'\n",
    insert: "import { Awards } from './Awards'\n",
  },
  {
    file: 'src/components/sections/index.tsx',
    before: '  Intro: ({ props }) => <Intro {...props} />,\n',
    insert: '  Awards: ({ props }) => <Awards {...props} />,\n',
  },
]

export function applyCoreFixture(site) {
  for (const edit of coreEdits) {
    const file = path.join(site, edit.file)
    const raw = readFileSync(file, 'utf8')
    const text = raw.replace(/\r\n/g, '\n')
    const anchor = edit.after || edit.before
    if (text.split(anchor).length !== 2)
      throw new Error(
        `${edit.file}: the fixture's anchor ${JSON.stringify(anchor)} is not there once.`,
      )
    const changed = text.replace(anchor, edit.after ? anchor + edit.insert : edit.insert + anchor)
    writeFileSync(file, raw.includes('\r\n') ? changed.replace(/\n/g, '\r\n') : changed)
  }
  cpSync(files, site, { recursive: true })
}
