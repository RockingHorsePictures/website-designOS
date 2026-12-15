#!/usr/bin/env node
import { startWizard } from './server.mjs'
import { supportedNode } from './workflow.mjs'
// The website's CMS (Payload) needs a patched Node release on a supported major line.
if (!supportedNode(process.versions.node))
  throw new Error(
    `Node.js ${process.versions.node} is not supported. Install Node.js 24 LTS (24.22.3 or newer), then run this command again.`,
  )
await startWizard({ openBrowser: !process.argv.includes('--no-open') })
