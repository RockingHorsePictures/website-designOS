'use client'
import { useState } from 'react'
import workspace from '../../site-workspace.json'

export function BuildGuide() {
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [copied, setCopied] = useState(false)
  const repository = workspace.repositoryUrl || 'the Design OS repository open in this workspace'
  const prompt =
    mode === 'existing'
      ? `I want to start designing and building this company's website using the existing Design OS foundation. Open ${repository}${workspace.foundationBranch ? `, starting from ${workspace.foundationBranch}` : ''}. Read START_HERE.md, AI_SITE_CONTRACT.md, docs/DESIGN_HANDOFF.md and docs/AI_TOOLKIT.md first; in Claude Code, use the /designos-build skill and the design-os MCP tools. Read docs/AI_CONNECTION.md, run npm run ai:check and npm run ai:context in this installed website folder, and read the resulting .designos/ai-context.json before changing brand or content values. If the connection is missing, follow the documented ai:connect repair; never ask me to paste passwords into chat. In a browser-only chat, use the attached website context for planning and explain the connected coding workspace needed for writes. The live site's approvals are authoritative; defaults are editable, approved choices require care, and locked values must not be changed or bypassed. Make CMS changes only through the AI connection (drafts in live while I allow AI edits), never with database credentials. Ask the owner to unlock any conflicting field, then have it locked again after review. This authorises the website design phase. Preserve the CMS, editable content, brand assets, section contracts and whole-site Preview/Live releases. Design something bespoke to this company rather than a template: the base section library is only a safety net for later editing. Build each distinctive part as an editable section so I can maintain the site without AI. Gather my company brief, approved content and visual references, then establish the sitemap and representative desktop/mobile designs (Claude Design exploration is optional). Implement and test in a feature branch and show a protected code preview. Live stays unchanged until I publish, and code goes live only after a separate release approval.`
      : `Create a separate new company website using the guided Design OS installer from https://github.com/RockingHorsePictures/website-designOS. Read START_HERE.md and docs/NEW_SITE.md. Use the installer or clean starter export to make a fresh project; preserve AI_SITE_CONTRACT.md, approval locks and whole-site publishing. Give it its own repository, database, media storage, secrets and hosting project. Do not copy this site's customisations or connect it to this site's resources. Gather my company name, site brief and approved assets, then build and test its website in a feature branch. Live stays on Coming soon until the owner publishes a reviewed site release.`
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([`# Website AI handoff\n\n${prompt}\n`], { type: 'text/markdown' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'website-ai-handoff.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section aria-label="Build your website with AI" className="dos-build-guide">
      <details>
        <summary>
          <span className="dos-build-symbol" aria-hidden="true">
            ✦
          </span>
          <span>
            <strong>Build your website with AI</strong>
            <span>Start a design conversation, with your website’s structure ready to go.</span>
          </span>
          <span className="dos-build-expand" aria-hidden="true">
            +
          </span>
        </summary>
        <div className="dos-build-content">
          <p>
            Open this website’s folder in Claude Code (terminal, desktop app or IDE), or another AI
            coding tool, and paste these instructions. This editor manages content; your AI
            workspace handles design and code.
          </p>
          <label htmlFor="build-mode">What are you starting?</label>{' '}
          <select
            id="build-mode"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as 'existing' | 'new')
              setCopied(false)
            }}
          >
            <option value="existing">Design this website</option>
            <option value="new">Start a separate website</option>
          </select>
          <p>
            {mode === 'existing'
              ? 'Use this project. A new conversation does not require a new website or database.'
              : 'Use a fresh project for each company. The reusable starter carries the editing system and contract; each site gets separate content and services.'}
          </p>
          <label htmlFor="build-instructions">Instructions to give your AI workspace</label>
          <textarea id="build-instructions" readOnly value={prompt} rows={6} />
          <div className="dos-button-row">
            <button className="dos-button dos-button--primary" type="button" onClick={copy}>
              {copied ? 'Instructions copied' : 'Copy instructions'}
            </button>{' '}
            <button className="dos-button" type="button" onClick={download}>
              Download instructions
            </button>
          </div>
          <p className="dos-helper" role="status">
            {copied
              ? 'Paste these instructions into your connected AI workspace, then add your brief and references.'
              : 'You can also select and copy the text directly.'}
          </p>
          <p>
            {workspace.repositoryUrl && (
              <>
                <a
                  href={`${workspace.repositoryUrl}/tree/${workspace.foundationBranch || 'main'}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open project on GitHub
                </a>{' '}
                ·{' '}
              </>
            )}
            <a href="https://code.claude.com/docs" target="_blank" rel="noreferrer">
              Claude Code documentation
            </a>
          </p>
          <h3>Connect your AI workspace</h3>
          <p>
            On the computer used for installation, open this website’s folder. Claude Code offers
            the included <code>design-os</code> tools automatically; other tools can run{' '}
            <code>npm run ai:check</code>, then <code>npm run ai:context</code>. Setup provides a
            code-preview contributor and read-only Production access. Passwords stay in private
            local files; you do not need to paste a login into chat.
          </p>
          <p>
            Upgrading an older installation? Ask your coding workspace to follow
            <strong> docs/AI_CONNECTION.md</strong> and run <code>npm run ai:connect</code> after
            applying the update and its migration. This preserves your content and administrator
            account.
          </p>
          <p>
            In a browser chat, attach the instructions and download below. It contains your current
            content, brand choices and locks, with no credentials. Refresh it before further
            changes. A download supplies context; building and saving changes requires a coding
            workspace connected to your repository and this site’s private development
            configuration.
          </p>
          <a className="dos-button" href="/api/ai-context" download>
            Download website context
          </a>
          <p className="dos-helper">
            Only this CMS environment is included. Use Production’s admin for authoritative brand
            approvals. The export may contain unpublished editorial content: share it with your
            chosen AI workspace only. Another computer or cloud session needs its own secure
            connection setup; your browser login is not shared automatically.
          </p>
          <p>
            Prepare your assets: <a href="/admin/globals/site-settings">Company &amp; logos</a> ·{' '}
            <a href="/admin/collections/fonts">Font files</a> ·{' '}
            <a href="/admin/globals/theme">Colours &amp; typography</a>
          </p>
        </div>
      </details>
    </section>
  )
}
