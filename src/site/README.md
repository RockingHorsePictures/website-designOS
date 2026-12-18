# This site's own code

Everything under `src/site/` belongs to this website. Design OS updates never change or delete it
(they only add a registry file a newer release introduces). Put bespoke work here rather than in
Design OS's files, and updates apply without conflicts.

| File                  | What it registers                                       |
| --------------------- | ------------------------------------------------------- |
| `sections/schemas.ts` | Section shapes (`defineSectionSchema`), pure            |
| `sections/index.ts`   | Section fields, renderers and loaders (`defineSection`) |
| `appearance.ts`       | Tones and spacing editors choose for any section        |
| `tokens.ts`           | Type scale, spacing, radius, shadow, motion; colours    |
| `collections.ts`      | CMS collections                                         |
| `globals.ts`          | CMS globals                                             |
| `layout.tsx`          | Header, footer and regions around the main content      |
| `styles.css`          | Styles loaded after Design OS's                         |

Start a new section with `npm run section:new -- <Type>`: it writes the section's folder and lists it in both registries.

Site migrations stay in `src/migrations/` (see docs/SECTIONS.md, "Where site code lives").

If this site changed Design OS's own files (header, footer, sections, styles), docs/MOVING_TO_SRC_SITE.md
says how to move those changes here.
