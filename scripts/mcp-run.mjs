// Running one of the site's own scripts for an MCP tool (scripts/mcp.mjs): its output, its exit
// code, and whether it was stopped for taking too long.
import { spawn } from 'node:child_process'

export const DEFAULT_TIMEOUT = 180_000

export function runCommand(args, { cwd, timeout = DEFAULT_TIMEOUT } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, windowsHide: true, env: process.env })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, timeout)
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: null, timedOut, stdout: '', stderr: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({
        code,
        timedOut,
        stdout: stdout.trim(),
        stderr: stderr.replace(/npm notice.*\n?/g, '').trim(),
      })
    })
  })
}

// Why a command failed, in words, or '' when it succeeded. A command that was stopped (a timeout,
// or a signal) has no exit code; it is a failure, never output to parse.
export function failure(r, what, timeout = DEFAULT_TIMEOUT) {
  if (r.timedOut)
    return `${what} took longer than ${Math.round(timeout / 1000)} seconds and was stopped. Try again, or narrow the request.`
  if (r.code === 0) return ''
  return (
    r.stderr ||
    r.stdout ||
    `${what} stopped unexpectedly${r.code === null ? '' : ` (exit code ${r.code})`}.`
  )
}
