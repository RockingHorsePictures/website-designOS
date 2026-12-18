import { execFileSync, type ExecFileSyncOptions } from 'node:child_process'
import path from 'node:path'

// Runs a pinned tool with npx, through Node itself rather than a shell: npm (npm run
// test:performance) names its own script in npm_execpath, and npx's sits beside it.
export function npx(args: string[], options: ExecFileSyncOptions = {}) {
  const npm = process.env.npm_execpath
  if (!npm) throw new Error('Run the performance tests with npm run test:performance.')
  return execFileSync(
    process.execPath,
    [path.join(path.dirname(npm), 'npx-cli.js'), '--yes', ...args],
    {
      timeout: 180_000,
      maxBuffer: 64 * 1024 * 1024,
      ...options,
    },
  )
}
