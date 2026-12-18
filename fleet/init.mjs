#!/usr/bin/env node
// Makes the fleet repository's files in a new folder: node fleet/init.mjs ../design-os-fleet
// Then create a private GitHub repository from that folder (README.md, step 1).
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function initFleet(target) {
  if (existsSync(target) && readdirSync(target).length)
    throw new Error(`${target} is not empty. Choose a new folder.`)
  const source = path.dirname(fileURLToPath(import.meta.url))
  mkdirSync(path.join(target, '.github', 'workflows'), { recursive: true })
  for (const name of ['check.mjs', 'dispatch.mjs', 'keys.mjs', 'sign.mjs', 'README.md'])
    cpSync(path.join(source, name), path.join(target, name))
  cpSync(path.join(source, 'sites.example.json'), path.join(target, 'sites.json'))
  for (const name of ['fleet-check.yml', 'fleet-update.yml'])
    cpSync(path.join(source, 'workflows', name), path.join(target, '.github', 'workflows', name))
  writeFileSync(
    path.join(target, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }, null, 2) + '\n',
  )
  writeFileSync(
    path.join(target, '.gitignore'),
    'status.json\nfleet-private-key.txt\nnode_modules/\n',
  )
  writeFileSync(
    path.join(target, 'STATUS.md'),
    '# Design OS fleet\n\nThe first check has not run yet.\n',
  )
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const target = process.argv[2]
  if (!target) {
    console.error('Usage: node fleet/init.mjs <new folder>')
    process.exit(1)
  }
  initFleet(path.resolve(target))
  console.log(`Fleet files are in ${target}. Next: README.md, step 1.`)
}
