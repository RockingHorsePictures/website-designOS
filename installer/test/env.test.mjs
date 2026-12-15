import test from 'node:test'
import assert from 'node:assert/strict'
import { parseEnv } from 'node:util'
import { envFileText, envLine, supportedNode } from '../workflow.mjs'

test('environment files round-trip values containing quotes, # and =', () => {
  const values = {
    A: 'ab"cd#x',
    B: "it's = fine",
    C: 'plain',
    D: 'postgresql://u:p@h/db?sslmode=require',
  }
  // Node 26's parseEnv returns a null-prototype object; compare plain copies.
  assert.deepEqual({ ...parseEnv(envFileText(values)) }, values)
})

test('values that cannot be stored safely are refused', () => {
  assert.equal(envLine('line\nbreak'), null)
  assert.equal(envLine('all\'three"`'), null)
  assert.throws(() => envFileText({ BAD: 'x\ny' }), /cannot be stored safely/)
})

test('the installer accepts only Node versions the CMS supports', () => {
  for (const v of ['22.23.5', '22.30.0', '24.22.3', 'v24.30.1', '26.13.1', '27.0.0'])
    assert.equal(supportedNode(v), true, v)
  for (const v of ['20.18.1', '22.23.4', '23.11.0', '24.22.2', '25.9.0', '26.13.0'])
    assert.equal(supportedNode(v), false, v)
})

test('package.json engines match the installer check', async () => {
  const { readFileSync } = await import('node:fs')
  const site = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
  const installer = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(site.engines.node, '^22.23.5 || ^24.22.3 || >=26.13.1')
  assert.equal(installer.engines.node, site.engines.node)
})
