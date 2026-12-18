#!/usr/bin/env node
// Urgent update: starts each site's "Design OS update" workflow now instead of waiting for its
// weekly run, so a security release becomes an update pull request on every site within minutes.
// Merging stays with each site's owner. Usage: node dispatch.mjs [site names, comma-separated]
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { githubClient } from './check.mjs'

export async function dispatchUpdates(sites, github, only = []) {
  const chosen = sites.filter((site) => site.repo && (!only.length || only.includes(site.name)))
  const outcomes = []
  for (const site of chosen) {
    try {
      const repo = await github('GET', `/repos/${site.repo}`)
      await github('POST', `/repos/${site.repo}/actions/workflows/designos-update.yml/dispatches`, {
        ref: repo.default_branch || 'main',
      })
      outcomes.push({ name: site.name, ok: true })
    } catch (error) {
      outcomes.push({
        name: site.name,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return outcomes
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sites = JSON.parse(
    readFileSync(fileURLToPath(new URL('./sites.json', import.meta.url)), 'utf8'),
  )
  const only = (process.argv[2] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const github = githubClient(process.env.FLEET_GITHUB_TOKEN || '')
  const outcomes = await dispatchUpdates(sites, github, only)
  for (const o of outcomes)
    console.log(o.ok ? `✓ ${o.name}: update started` : `✗ ${o.name}: ${o.error}`)
  if (outcomes.some((o) => !o.ok)) process.exitCode = 1
}
