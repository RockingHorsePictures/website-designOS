// Shared by the updater tests: a fake GitHub and options pointing the updater at local releases.
import { execFileSync } from 'node:child_process'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
// A fake GitHub: records pull requests instead of opening them.
export function fakeGitHub(open = []) {
  const calls = { created: [], closed: [] }
  return {
    calls,
    openFor: (root, branch) => calls.created.filter((pr) => pr.branch === branch),
    listOpen: () => open,
    create: (root, pr) => {
      calls.created.push({ ...pr, url: `https://example.test/pull/${calls.created.length + 1}` })
      return calls.created.at(-1).url
    },
    close: (root, number, comment) => calls.closed.push({ number, comment }),
  }
}
export const testOptions = (upstream, github = fakeGitHub()) => ({
  upstream,
  github,
  releaseCommit: async (tag) => git(upstream, 'rev-parse', `${tag}^{commit}`).trim(),
  // The update job's checks need a real site; these releases are only a few files.
  runChecks: () => [{ name: 'Unit tests', command: 'npm test', ok: true }],
})
