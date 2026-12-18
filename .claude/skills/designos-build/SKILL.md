---
name: designos-build
description: Start or continue building a bespoke website on Design OS — brief intake, sitemap, visual direction (optionally via Claude Design), bespoke React sections wired to the CMS, page composition and verification — so the owner ends up with a unique site they can edit themselves. Use when the owner asks to design, build, redesign or extend their website.
---

# Build a bespoke Design OS website

The goal is a site that looks and feels made for this company, on a structure the owner can manage afterwards without AI: edit copy, swap images, add pages and rearrange sections in the CMS.

**Bespoke first.** The base section library (`npm run sections -- catalog`) is a safety net for post-launch editing, not a template. Do not start from it or design around it. Design the site the brief deserves, then express each distinctive part as an editable section (see `designos-new-section`). Reuse a base section only where it genuinely fits the design, restyled to match.

## 0. Ground rules (read once per session)

- Read `AI_SITE_CONTRACT.md` and `START_HERE.md`. Run `designos_check` then `designos_context`; respect locked fields and the live site's approvals.
- The owner must explicitly authorise design work. If they have not, ask.
- Never invent facts, clients, results, awards or locations. Missing facts are questions or clearly marked placeholders.
- Work on a feature branch. Live stays unchanged until the owner publishes, and code goes live only when its pull request is merged.

## 1. Brief

Collect or confirm, and record what you learn in the Search Strategy global (`cms_write` to `search-profile`): company and proposition, audiences and their questions, goals and primary actions, tone, approved terminology and prohibited claims, competitors or references with what the owner likes and dislikes, required pages and functions, brand assets (logo, fonts, imagery), constraints (accessibility, languages, budget for motion). Ask for approved facts; add them as Approved Facts with sources, left as `pending` for a person to verify.

## 2. Structure

Propose a sitemap and a content-to-template map: which content is structured records (Services, Case Studies, Team, Clients) versus composed Pages. Use `structure-reviewer` for a second opinion on a large site. Get the owner's approval before designing.

## 3. Visual direction

Offer the owner a choice:

- **Direct in Claude Code (default).** Produce two or three distinct directions as real, rendered pages: homepage hero plus one inner template, on mobile and desktop. Take screenshots and iterate.
- **Claude Design exploration (optional).** Useful when the owner wants to explore many visual options quickly or collaborate visually. Run `designos-import-design` step 1 to prepare a brief that keeps designs within the editable structure. After the owner exports or hands off from Claude Design, continue with `designos-import-design`.

Agree one direction on the homepage, one service and one case study (mobile and desktop) before building everything.

## 4. Build

1. Theme: set colour tokens and fonts in the CMS (Theme global; upload licensed WOFF2 files to Font files). Locked tokens are off limits. Put the design's type scale, spacing, radius, shadow and motion in `src/site/tokens.ts`, with its starting colours. If it has a dark version, set its dark colours and turn on Theme → Colour modes "Light and dark" with the owner.
2. Global layout: header, navigation, footer in `src/site/layout.tsx` and `src/site/styles.css`. Compose them from `SiteLogo`, `MainMenu`, `LanguageSwitcher`, `FooterNavigation` and `ResponsiveMenu` or design your own, reading menus with `menuOf` and marking the current page with `linkState`/`itemActive` (`aria-current`). Choose an optional `pageTransition`. Site CSS stays unlayered, so it wins over Design OS's. Replace the neutral `src/styles/proof.css` look; keep its accessibility and reduced-motion rules.
3. Sections: implement each distinctive block as a registered section (`designos-new-section`), with an `example` and `variants` for the contract fixture page. Use containers (`slots`) for tabs or split layouts, and the site's tones and spacing in `src/site/appearance.ts`. Restyle any base sections you keep.
4. Templates: case study, service and index templates in `src/components/site/` keep their data contracts.
5. Content: compose pages with `list_sections`, `validate_composition` and `cms_write` (drafts in `live` while the owner allows AI edits; `local` for development without a live connection; otherwise give the owner the exact change). Upload approved images with `cms_upload_image` and real alt text.

## 5. Verify

`npm run typecheck && npm run lint && npm test && npm run build`, then the browser tests, including the contract fixture page (`tests/contract/contract.spec.ts`: every section at 390 and 1440px, WCAG 2.2 AA). Check the composer can add, edit and reorder every section, `/workspace-preview` shows drafts, and a site Preview renders. Run the `design-reviewer` subagent on the composed pages (`preview_page` with `draft: true` screenshots them at 390, 768 and 1440 px) and fix what it finds. Run `designos-audit` against the preview for accessibility, schema and content, and `performance-auditor` before launch. Hand over with a short owner guide to what they can now edit (update EDITOR_GUIDE.md if new sections need explanation).
