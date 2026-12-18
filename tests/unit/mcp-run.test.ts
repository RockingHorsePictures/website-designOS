import { describe, expect, it } from 'vitest'
import { failure, runCommand } from '../../scripts/mcp-run.mjs'

// How the MCP server runs the site's scripts for a tool, and what it says when one fails.
const node = (code: string) => ['-e', code]

describe('MCP tool commands', () => {
  it('returns the output of a command that succeeded', async () => {
    const r = await runCommand(node('console.log("  done  ")'))
    expect(r).toMatchObject({ code: 0, timedOut: false, stdout: 'done' })
    expect(failure(r, 'The audit')).toBe('')
  })

  it('says why a command failed, from what it printed', async () => {
    const r = await runCommand(
      node('console.error("npm notice x\\nThe site could not be reached."); process.exit(2)'),
    )
    expect(r.code).toBe(2)
    expect(failure(r, 'The audit')).toBe('The site could not be reached.')
  })

  it('says a command stopped when it printed nothing', async () => {
    const r = await runCommand(node('process.exit(3)'))
    expect(failure(r, 'The audit')).toBe('The audit stopped unexpectedly (exit code 3).')
  })

  it('stops a command that takes too long, and says so', async () => {
    const started = Date.now()
    const r = await runCommand(node('setTimeout(() => console.log("late"), 30000)'), {
      timeout: 500,
    })
    expect(Date.now() - started).toBeLessThan(10_000)
    expect(r.timedOut).toBe(true)
    expect(r.stdout).toBe('')
    expect(failure(r, 'The screenshots', 300_000)).toBe(
      'The screenshots took longer than 300 seconds and was stopped. Try again, or narrow the request.',
    )
  })
})
