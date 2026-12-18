---
name: designos-new-section
description: Create or change an editable page section in a Design OS site — a bespoke component that owners can then add, reorder and edit in the page composer without code. Use when implementing a design as CMS-editable sections, adding a variant, or changing section props safely.
---

# Add an editable section

Design first, then expose the smallest useful editable API. Read `docs/SECTIONS.md` for the full contract.

**A website's bespoke section goes in `src/site/sections/`** (docs/SECTIONS.md, "A site's own sections"). Design OS updates never touch that folder. Start it with:

```sh
npm run section:new -- ProcessTimeline --category Proof --description "The steps of working with us." [--island]
```

This writes `src/site/sections/ProcessTimeline/`:

- `schema.ts`: the stored shape, with empty `defaults` and a filled-in `example` for tests and AI tools;
- `index.tsx`: composer fields and renderer. Build the fields from the helpers in `src/editor/registry/fields.tsx`, never by importing the composer's widgets: the helpers resolve to empty stand-ins when the public site renders the section on the server, which keeps the composer out of visitors' downloads;
- `ProcessTimeline.module.css`;
- `ProcessTimeline.test.ts`;
- with `--island`, `Island.tsx` and `Interactive.tsx`: interactive code that loads only when the section nears the screen, and only on pages that use it.

It also registers the section in `schemas.ts` and `index.ts`. Then replace the starter `heading` and `body` props with the design's own. Keep the `example` filled in and fitting the schema (`checkSiteSection` refuses one that doesn't).

The steps below apply to it in the same way, except where they name Design OS's files. Its data comes from its own `load`, and its records can live in a `src/site/collections.ts` collection.

A section in Design OS's own library (only when changing Design OS itself) is registered in **four places that must agree** (a unit test enforces this):

| Where                            | What                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/editor/registry/schema.ts`  | `sectionSchemas.<Type>` (zod props, `.strict()`) and `sectionMeta.<Type>` (label, category, description, empty defaults) |
| `src/editor/registry/config.tsx` | `sectionFields` entry: Puck fields for every prop (reuse `mediaField`, `link`, `idPicker`, `body`)                       |
| `src/components/sections/`       | the React renderer in `sectionRenderers.<Type>` (plain React, no async/server-only code)                                 |
| `tests/unit/registry.test.ts`    | covered automatically; add a case for any special validation                                                             |

## Steps

1. **Name and shape.** Choose a stable PascalCase `type` that describes purpose, not appearance (`ProcessSteps`, not `BlueCards`). Props hold content and meaningful options only (`layout`, `columns`), never raw CSS, colours or pixel sizes. Colours come from theme tokens (`var(--color-*)`), fonts from typography tokens; sizes, spacing, radius, shadow and motion use the scale tokens (`var(--text-*)`, `--space-*`, `--radius-*`, `--shadow-*`, `--duration-*`, `--ease-*`; changed per site in `src/site/tokens.ts`). Never hard-code a colour that must change in dark mode. `id`, `motion`, `anchor`, `appearance` (tones from `src/site/appearance.ts`) and `schedule` are added for you; don't add props for them.
2. **Content rules.** Replaceable copy and imagery are props. Structured records (case studies, services, people, clients) are referenced by ID with a `mode` (`all`/`manual`), never copied; name the prop `<singular>Id` or `<singular>Ids` after its collection (`awardIds` for `awards`) so transfer and locks follow it. Links use `linkRef` (validated by `safeLink`) or a prop named `href`, and Markdown with links goes in `body`, `intro`, `answer`, `description`, `transcript` or `quote`: links under other names aren't checked. Section props are translated with the page; a site collection the section shows marks translatable fields `localized: true`. Images use `mediaRef` (media ID + per-use alt + decorative). Long text uses the Markdown subset (`<Markdown source=… />`). Figures and testimonials link to Approved Facts (`factId`).
3. **Defaults** are empty or neutral — never sample marketing copy.
4. **Renderer.** Semantic HTML, one heading level below the page (`h2`, items `h3`; a section that can open a page declares `opening` in its schema and renders its heading at `ctx.headingLevel`, as Hero does: docs/SECTIONS.md, "Opening a page"), visible focus, reduced-motion safe, images through `MediaImage` or `ImageBox` (a fixed shape), or `next/image` with `imageSrc`; `preload={ctx.aboveFold}` only on an opening image (docs/SECTIONS.md). Add styles in the site's stylesheet using the section's class names.
   Motion: editors pick presets; mark the parts of a "One part after another" section with `data-motion-item`. Animation, 3D or scroll libraries go only in a lazy `Interactive.tsx` (`--island`) or `*.lazy.tsx` shown through `WhenVisible`, after checking `useReducedMotion()` (the lint rule enforces where they're imported).
   4a. **Holding other sections.** For tabs, accordions of panels or split layouts, don't add props that copy other sections' content: declare `slots: { panels: 'Panels' }` and render `ctx.slot?.('panels')`, so editors fill each slot with ordinary sections (docs/SECTIONS.md, "Containers"). Containers nest at most three deep.
5. **Data.** If it needs a new record type, extend `SectionData` (`src/components/sections/index.tsx`), `EditorData` (`src/editor/registry/config.tsx`, filled in by `src/app/(composer)/editor/[id]/page.tsx`) and `sectionData()` in `src/components/site/Sections.tsx`.
6. **Audits.** If it carries claims, links or media, check `src/lib/quality.ts` covers them; add structured data in `sectionSchemas()` of `src/lib/search/metadata.ts` only for visible content.
7. **Samples.** Keep a filled-in `example`, and add `variants` for each layout or option that looks different: they put the section on the contract fixture page (docs/SECTIONS.md, "The contract fixture page").
8. **Verify.** `npm run typecheck && npm run lint && npm test`, then `npx playwright test tests/contract/contract.spec.ts` (every section at 390 and 1440px, WCAG 2.2 AA), then open `/editor/<page id>`, add the section, save a draft and check `/workspace-preview/<slug>` at 390/768/1440px. Run `npm run sections -- catalog` to confirm it is listed for AI tools.

## Changing an existing section

Stored pages already use its props. Adding an optional prop with a default is safe **only** if old data still validates: make it `.optional()` or `.default()` in the schema and handle absence in the renderer. Renaming, removing or retyping a prop needs a new section version: raise `version` and add `migrate(props, from)`: in the section's `schema.ts` for a site's own section, in `src/editor/registry/versions.ts` for Design OS's. Stored data is upcast on read and stamped on save, so no data migration runs (docs/SECTIONS.md, "Changing a section's props"). Add a test upcasting props saved by each earlier version, and a note in IMPLEMENTATION_STATUS.md. Never repurpose an existing prop's meaning: rename it, so the change has a shape. Changing a section's `type` is not supported; add a new section instead.
