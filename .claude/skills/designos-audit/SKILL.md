---
name: designos-audit
description: Run a full website audit of a Design OS site — SEO, AEO/GEO (AI answer engines), structured data, content and claims, accessibility and site structure — then produce one prioritised action plan and optionally apply the safe fixes as workspace drafts. Use when asked to audit, review, optimise or health-check the website, its search visibility, AI visibility, schema or content.
---

# Design OS site audit

Combines measured data (crawler + CMS checks) with specialist review, then turns it into fixes an owner can approve.

## 1. Gather facts (do not skip)

1. `designos_check` (MCP) or `npm run ai:check` — confirm which environments are reachable. Use `live` (the live site) as the authoritative source; audits only read.
2. Decide the URL to crawl. Prefer the **Production URL** for search/AI-visibility conclusions: previews and local sites are deliberately noindex, and the crawler skips launch-only checks there. Ask the owner if unsure.
3. `audit_site` with that URL (or `npm run audit -- <url>`). Note the report directory it prints.
4. `site_health` for the CMS environment (or `npm run ai:health -- <environment>`).
5. Read `cms_read` global `search-profile` (goals, audiences, questions, prohibited claims).

## 2. Specialist review (parallel)

Launch these subagents together in one message, passing each the report directory, environment and the owner's goals. Ask each for at most ~15 prioritised findings:

- `seo-auditor`
- `answer-engine-auditor`
- `schema-auditor`
- `content-reviewer`
- `accessibility-auditor`
- `structure-reviewer`
- `design-reviewer` (screenshots at three widths; for a visual review)
- `performance-auditor` (Lighthouse and real visitors' Core Web Vitals; for speed)

Skip ones the owner did not ask about (for example "just check the schema" → `schema-auditor` only).

## 3. One action plan

Merge and de-duplicate. Write `.designos/audits/<dir>/action-plan.md` with:

- A three-line summary: overall state, biggest risk, biggest opportunity.
- **Fix now** (blockers, broken links, indexing mistakes, false or unsupported claims).
- **Next** (high-impact improvements), then **Later**.
- For each item: evidence, who can do it (**Owner in the CMS** / **AI draft for approval** / **Developer code change**), the exact field or file, and effort.

Present the summary and the Fix-now list in chat, with the path to the plan.

## 4. Apply (only if the owner asks)

- Write via `cms_write` to `live` (the live site's workspace, while the owner allows AI edits), or `local` for development without a live connection; otherwise give the owner the exact change. Changes land as workspace drafts; the owner reviews them, then uses Save to Preview and Publish to Live. You cannot approve, unlock, delete, verify facts or publish, and must not try.
- Apply the fixes as **one named batch**: the same `batchId` (e.g. `audit-2026-12-17`) and `batchName` (e.g. "Audit fixes, 17 Dec") on every write, with a one-sentence `rationale` each. The owner then reviews the batch in **Changes by AI**, keeps or undoes each change (or **Undo all**), and publishes. Tell the owner the batch name and link them to `/admin/ai-changes?batch=<batchId>`.
- For routine fixes (image descriptions, search titles and descriptions, FAQ answers from Approved Facts, related links), the owner can also use **Overview → Optimise**, which makes them with the site's own AI in the same kind of batch.
- Run `designos_context` first and skip locked fields; list them for the owner to unlock if needed.
- Factual copy must come from verified Approved Facts or the owner. Mark any AI-drafted claim and leave `claimsReviewed` for a person.
- Validate compositions with `validate_composition` before writing.
- Code changes (templates, schema generation) go on a feature branch with tests, following AI_SITE_CONTRACT.md.
- Re-run `audit_site` and `site_health` afterwards and report the before/after score.
