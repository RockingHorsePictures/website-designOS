# Design OS project instructions

Read START_HERE.md and AI_SITE_CONTRACT.md before changing this project. They carry the website architecture and handoff across conversations. Consult IMPLEMENTATION_STATUS.md for verified state. Preserve CMS editability and separate each company's resources. Only begin the visual website design phase when the user explicitly requests it.

Change website content through the AI connection (`live` while the owner allows AI edits, then `local`; otherwise give the owner the exact change), never with SQL or database credentials. Database or hosting skills (for example Neon's) are for the hosting account only: branches, backups and connection settings the owner asked for, never reading or writing a site's content tables.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
