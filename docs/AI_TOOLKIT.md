# AI toolkit

Design OS works with any AI coding agent that can read this repository. It is set up first for **Claude**: Claude Code (terminal, desktop app, IDE), Claude Desktop and Cowork. You use your existing subscription; nothing runs AI inside the CMS unless you configure it, and the website never depends on AI to be edited.

| Tool                    | What it gives the AI                                                                | Where it lives                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Project instructions    | Architecture rules, locks, facts policy                                             | `AGENTS.md` → `AI_SITE_CONTRACT.md`, `START_HERE.md` (`CLAUDE.md` imports `AGENTS.md`) |
| MCP server `design-os`  | CMS read/write as a restricted account, section catalog, site health, crawler audit | `scripts/mcp.mjs`, registered in `.mcp.json`                                           |
| Skills (slash commands) | Repeatable workflows                                                                | `.claude/skills/*/SKILL.md`                                                            |
| Subagents               | Parallel specialist reviews                                                         | `.claude/agents/*.md`                                                                  |
| CLI                     | The same capabilities for any agent or a person                                     | `npm run ai:*`, `npm run audit`, `npm run sections`                                    |

## Skills

| Command                   | Use it to                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `/designos-build`         | Brief → sitemap → visual direction → bespoke editable sections → pages → verification          |
| `/designos-import-design` | Prepare a Claude Design brief, then turn a handoff/export/screenshots into tokens and sections |
| `/designos-new-section`   | Add or change an editable section correctly (schema, composer fields, renderer, tests)         |
| `/designos-content`       | Add pages, FAQs, services and copy as drafts, with facts discipline                            |
| `/designos-audit`         | SEO, AEO/GEO, schema, content, accessibility and structure audit, and an action plan           |
| `/designos-launch-check`  | Go-live readiness: configuration, email, backups, crawler policy, release                      |

Claude also picks these skills up automatically when a request matches, for example "audit my site for AI search".

## Specialist subagents

`seo-auditor`, `answer-engine-auditor` (AEO/GEO), `schema-auditor`, `content-reviewer`, `accessibility-auditor`, `structure-reviewer`, `design-reviewer` (screenshots at phone, tablet and desktop widths) and `performance-auditor` (Lighthouse plus real visitors' Core Web Vitals). They are read-only reviewers. `/designos-audit` runs them in parallel on the same measured report and merges the results into one prioritised plan.

## MCP tools

| Tool                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `designos_check`                         | Which environments are reachable and each account's scope                                                                                                                                                                                                                                                                                                                                                            |
| `designos_context`                       | Refreshes `.designos/ai-context.json`: content, editable fields, approval states, and real visitors' Core Web Vitals (`performance`)                                                                                                                                                                                                                                                                                 |
| `cms_read` / `cms_write`                 | Read any protected collection or global (with `where`, `limit`, `select`, `sort`, `depth`; a large result is saved to `.designos/tmp/` and summarised); write drafts to `live` (while the owner allows AI edits) or `local`. Pass `locale` (for example `fr`) to read or write a translation. Set `position` (1 is first) on an ordered record to move it in the custom order                                        |
| `describe_collection`                    | A collection's or global's fields as JSON Schema (bespoke collections included), with which fields the AI may write, which can be locked and, for one record, each field's approval or lock                                                                                                                                                                                                                          |
| `cms_batch`                              | Up to 25 creates and updates written together: if one is refused, none is saved. One task, reviewed and undone together                                                                                                                                                                                                                                                                                              |
| `cms_upload_image`                       | Upload an image, with alt text: a file inside the site folder, or an `https://` address of a public image (downloaded on this computer, never by the site's server)                                                                                                                                                                                                                                                  |
| `list_sections` / `validate_composition` | Section catalog as JSON schema. `validate_composition` checks a page (or, with `kind: "block"`, a reusable block) before saving; with an `environment` it also checks every image, fact and record it points to exists there. It is an error when the composition is invalid or a record is missing                                                                                                                  |
| `site_health`                            | Whole-site CMS checks (links, orphans, duplicates, alt text, claims, brand details)                                                                                                                                                                                                                                                                                                                                  |
| `preview_page`                           | Screenshots pages at 390, 768 and 1440 px with reduced motion off and on (`live`, `local` or any address; `draft: true` for unpublished drafts, signed in as the AI connection). Returns the first screen at each width as images, full-page files under `.designos/screenshots/`, headings, sideways scrolling (layout breaks), console errors and failed requests. Uses Playwright's Chromium, else Chrome or Edge |
| `audit_site`                             | Crawls a URL and writes `report.md` / `report.json` under `.designos/audits/`, including the theme colours' contrast in light and dark mode                                                                                                                                                                                                                                                                          |

Every CMS call goes through `scripts/ai.mjs`. On a hosted site that's the `live` environment: an owner-approved connection over HTTPS (`npm run ai:connect -- live https://your-site.com`) that reads the workspace and saves drafts only while the owner allows AI edits, with every change listed for review and undo ([AI_CONNECTION.md](AI_CONNECTION.md)). AI accounts cannot approve, unlock, delete, verify facts, sign off factual review or publish. Locked fields are rejected by the CMS itself. Credentials never appear in tool output.

For the `local` environment (and older installer database profiles) the server keeps one bridge running per environment. It signs in once, so only the first call waits for the CMS to start (about 2 seconds); later calls take milliseconds. Before every request it checks that the AI account still exists with the same scope, so a revoked account stops working at once. It restarts when the site's code or env files change, stops after 10 idle minutes, and stops with the server. `live` goes over HTTPS and needs none.

The server speaks MCP protocol versions 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05, and answers a client asking for any other with the newest. A tool that fails returns an error result (`isError`) saying what went wrong, including the path of each invalid field. A command that runs too long (3 minutes, 5 for `preview_page`, 15 for `audit_site`) is stopped and says so.

## Connect

**Claude Code** (terminal, desktop app or IDE): open the website folder. Claude Code reads `.mcp.json` and asks you to approve the `design-os` server once. Check it with `/mcp`. Skills appear under `/`.

**Claude Desktop**: add the server to `claude_desktop_config.json` (Settings → Developer → Edit Config; on Windows `%APPDATA%\Claude\claude_desktop_config.json`, on macOS `~/Library/Application Support/Claude/claude_desktop_config.json`), then fully quit and reopen Claude:

```json
{
  "mcpServers": {
    "design-os": {
      "type": "stdio",
      "command": "node",
      "args": ["C:\\path\\to\\your-site\\scripts\\mcp.mjs"]
    }
  }
}
```

The server runs in the website folder named by its path, so each site gets its own entry (`design-os-acme`, `design-os-other`). Never point one site's entry at another site's folder.

**Cowork**: Cowork can use local MCP servers when they are added through its developer or plugin settings (your organisation's admin may need to enable this). Use the same command and path as Claude Desktop. Without that, Cowork can still plan and review using the credential-free **website context** download from the admin Overview.

**Other agents (Codex, Cursor and others)**: `AGENTS.md` is read automatically by most. Use the CLI equivalents below, or register `node scripts/mcp.mjs` as an MCP server if the agent supports MCP.

## CLI equivalents

```sh
npm run ai:check                      # reachable environments and scope
npm run screenshot -- live /about --draft   # screenshots (see preview_page)
npm run ai:context                    # refresh .designos/ai-context.json
npm run ai:health -- live             # whole-site CMS checks
npm run ai:request -- live req.json   # read/create/update/upload (see docs/AI_CONNECTION.md)
npm run sections -- catalog           # section library as JSON schema
npm run sections -- validate page.json
npm run audit -- https://your-site.com --max 300
npm run content:export                # content bundle for Overview → Import content on the live site
```

Protected Vercel previews: set `VERCEL_AUTOMATION_BYPASS_SECRET` in your shell before `npm run audit` so the crawler can reach them.

## What the audits cover

- **SEO**: titles, descriptions, canonicals, indexability, sitemap and robots, duplicates, headings, internal links and orphans, redirects, Open Graph, response time.
- **AEO / GEO**: crawler access split into search engines, AI answer engines (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot and others) and AI training crawlers, each controlled in Search Strategy; `/llms.txt`; FAQ coverage; entity consistency; content depth; citable facts.
- **Schema**: JSON-LD validity, required properties, `@id` graph, rich-result opportunities.
- **Content**: claims versus Approved Facts, prohibited claims, tone, clarity, placeholders, calls to action.
- **Accessibility**: headings, alt text, link names, form labels, contrast of theme tokens, iframes, language.
- **Structure**: sitemap, navigation, gaps, overlaps, conversion paths.

The crawler measures; the subagents judge; the owner approves. Owners without AI still get the deterministic checks in the admin: **Overview → Site health**, and **Search & quality → Check this page** on each record.

## Claude Design or Claude Code for visual design?

Both, for different jobs. Claude Design is quicker for exploring many visual directions and for collaborating with people who prefer a canvas. Claude Code produces the production result, because only it can wire components to the CMS, tokens, locks and tests. The recommended flow is optional exploration in Claude Design, then implementation in Claude Code with `/designos-import-design`. Designing directly in Claude Code (rendered pages plus screenshots) remains the default and works well. See docs/DESIGN_HANDOFF.md.
