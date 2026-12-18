# Sections: the editable page structure

Pages are composed of **sections** that owners add, reorder, edit and remove in the page composer (`/editor/<page id>`) without code. Each section is a typed, validated content contract plus a React renderer.

## Bespoke first

The base library below exists so owners can keep building pages after launch. **It is not a template and should not steer a site's design.** A site's AI build designs what the brief deserves, then registers each distinctive block as its own section (for example `ServiceMatrix`, `ProcessTimeline`, `ShowreelHero`). It restyles or retires base sections as the design requires. The CMS structure stays the same; the look is the site's own.

## Base library

| Type               | Label                 | Purpose                                                                                                                                                                    |
| ------------------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Hero`             | Hero                  | Opening statement, optional image and two actions; layouts stacked/split/background                                                                                        |
| `Intro`            | Introduction          | Heading and short paragraph (from 0.1)                                                                                                                                     |
| `Text`             | Text                  | Formatted text: paragraphs, subheadings, lists, links                                                                                                                      |
| `TextMedia`        | Text and image        | Text beside an image                                                                                                                                                       |
| `Media`            | Image                 | One image with caption                                                                                                                                                     |
| `Gallery`          | Gallery               | Several images                                                                                                                                                             |
| `Video`            | Video                 | Vimeo/YouTube with transcript and VideoObject data                                                                                                                         |
| `Features`         | Feature list          | Items in 2–4 columns with optional link/image                                                                                                                              |
| `Stats`            | Figures               | Key figures, each linked to an Approved Fact                                                                                                                               |
| `Quotes`           | Testimonials          | Attributed quotes, each linked to an Approved Fact                                                                                                                         |
| `Logos`            | Client logos          | From Client records                                                                                                                                                        |
| `FAQ`              | Questions and answers | Visible Q&A that can publish FAQPage data                                                                                                                                  |
| `SelectedProjects` | Selected case studies | Case Study records: latest, featured or chosen (from 0.1)                                                                                                                  |
| `Services`         | Services              | Service records: all or chosen                                                                                                                                             |
| `Team`             | Team                  | Team Member records: all or chosen                                                                                                                                         |
| `CallToAction`     | Call to action        | Prompt with one link (from 0.1)                                                                                                                                            |
| `Contact`          | Contact               | Site Settings contact details and an enquiry form (stored under **Enquiries**)                                                                                             |
| `Steps`            | Steps                 | A numbered process                                                                                                                                                         |
| `Pricing`          | Pricing               | Plans with price, features and an action each                                                                                                                              |
| `Posts`            | Blog posts            | Posts: latest, featured, by category or chosen                                                                                                                             |
| `Form`             | Form                  | A form built under Enquiries → Forms                                                                                                                                       |
| `Embed`            | Embed                 | Allowlisted embeds: Google Maps, OpenStreetMap, Calendly, Cal.com, Spotify, SoundCloud, Typeform, Google Forms, Airtable, Loom, Figma, CodePen, Vimeo, YouTube (no-cookie) |
| `GlobalBlock`      | Reusable block        | Sections from a Reusable block, edited once                                                                                                                                |
| `Columns`          | Columns               | Two or three columns, each holding ordinary sections (one level deep)                                                                                                      |

List sections (`SelectedProjects`, `Services`, `Team`, `Logos`, `Posts`) take an optional `order`: `default` (Site Settings → Listing order), `custom`, `newest`, `oldest`, `az` or `za`. Hand-picked records (`mode: 'manual'`) keep the order they were chosen in, and `latest` means newest. Bespoke list sections should use `pick()` or `sortDocs()` from `src/lib/ordering.ts` rather than sorting by hand, so the owner's order choices keep working.

Every section also accepts an optional `motion` preset (`none`, `fade`, `rise`, `zoom`, `slide`). Presets are defined in CSS and disabled for reduced-motion users.

`npm run sections -- catalog` prints every section's props as JSON schema. That output, not this table, is authoritative, and it includes bespoke sections once they are registered.

A page can hide its default header (title and summary) with the composer's **Page header → Hide** option; the first section must then be a Hero, whose heading becomes the page's `h1`.

## The contract

A section is defined in four places that a unit test (`tests/unit/registry.test.ts`) keeps in step:

1. `src/editor/registry/schema.ts`: `sectionSchemas.<Type>` (zod, strict) and `sectionMeta.<Type>` (label, category, description, empty defaults).
2. `src/editor/registry/config.tsx`: composer fields for every prop.
3. `src/components/sections/index.tsx` (or a file it imports): `sectionRenderers.<Type>`, plain React shared by the composer and the public site.
4. Data: sections that reference records read them from `SectionData`, which is resolved from the immutable site release by `src/components/site/Sections.tsx` and from the workspace by the editor page (`src/app/(composer)/editor/[id]/page.tsx`).

Compositions are translatable: each language can have its own sections (untranslated languages fall back to the main one). Columns store nested sections in their `first`, `second` and `third` props; `allSections()` walks them.

Rules:

- Props carry content and meaningful options only. No raw CSS, colours, pixel sizes or HTML.
- Copy and images are props. Records (case studies, services, people, clients) are referenced by ID, never copied. Name reference props after their collection, `<singular>Id` or `<singular>Ids` (`projectIds`, `serviceIds`, `memberIds`, `clientIds`, `postIds`, `categoryId`, `formId`, or `awardIds` for a bespoke `awards` collection). Content transfer (`npm run content:export` → Import content) then reconnects them to the right records on another site. Other names are reported for checking by hand.
- Links use `linkRef` (validated). Images use `mediaRef` (media ID, per-use alt, decorative). Long text uses the Markdown subset: blank line for a paragraph, `## ` subheading, `- ` list, `**bold**`, `[label](/path)`. It renders to React only, never raw HTML.
- Figures and testimonials link to Approved Facts. Structured data comes only from visible content.
- Defaults are empty. Validation rejects unknown sections and unknown props, so stored data stays trustworthy.

## Changing sections safely

Pages, page versions and published releases already store section props. Additive, optional props are safe. Use `/designos-new-section` in Claude Code, or follow its checklist in `.claude/skills/designos-new-section/SKILL.md`.

### Changing a section's props

For any other change (renaming, removing or retyping a prop, or changing what one means), version the section in `src/editor/registry/versions.ts` instead of rewriting stored data:

1. Raise the section's `version` (every section starts at 1).
2. Give it `migrate(props, from)`, which returns the current props from props saved at version `from`. It must handle every earlier version, and may throw if it can't (the section is then left as saved).
3. Change the schema, defaults, fields and renderer to the new shape.
4. Test the upcast on real props saved by each earlier version (see `tests/unit/section-versions.test.ts`).

Sections are upcast whenever they are read: the composer, previews, the public site from releases, quality checks, the AI bridge's validation and `npm run check:content`. Nothing is rewritten in the database. A save stores the current shape and stamps the version as `props._v`. Saved sections with no `_v` count as version 1, unless they already fit the current rules. So a change to what a prop means needs a renamed prop: a change with no change of shape can't be told apart.

### When a section can't be shown

A page shows every section that fits its rules. A section that doesn't (an unknown type, an invalid setting, a repeated ID) is left out and reported in the server log as `[designos] pages #<id>: skipped …`; the rest of the page still shows. Open the page in the composer to repair or remove it. Releases work the same way: one in an older format is upcast (`releaseUpcasters` in `src/lib/release-format.ts`), and one that can't be read shows no published content rather than an error. Every release records the Design OS version that made it (`designosVersion`).

## Where site code lives

A website's own code stays out of Design OS's files, so updates apply without conflicts.

- **`src/site/`** belongs to the site. Updates never change or delete anything there. They only create a registry file a site doesn't have yet, when a newer release adds one.
- **Customisation roots.** `customisationRoots` in `designos-release.json` lists the core places a site may change. Changes there are merged by updates, and a conflict keeps both versions for review.
- **`designos-overrides.json`** declares any other core file the site has taken over or removed, each with a reason. Updates leave those files as they are, and the update pull request lists upstream changes to them to compare by hand:

  ```json
  {
    "owned": [
      { "path": "src/components/site/SiteChrome.tsx", "reason": "Bespoke header and footer" }
    ],
    "deleted": [{ "path": "tests/e2e/demo.spec.ts", "reason": "Starter demo tests" }]
  }
  ```

  A path ending in `/` covers a folder. A malformed file stops the update before anything changes.

- **Other core files.** An update pull request names any other core file the site changed without declaring it. Move the change into `src/site/` or a customisation root, or declare the file.
- **Migrations.** Site migrations stay in `src/migrations/`, beside Design OS's own. Payload diffs each new migration against the newest schema snapshot in that one folder. Updates rebuild the migration index and carry the release's schema change into the site's newer snapshots, so site migrations never conflict.
- **Product-only files.** Design OS's own status, roadmap and history (`IMPLEMENTATION_STATUS.md`, `site-workspace.json`, `docs/ROADMAP_1.0.md`, `docs/history/`) never reach a site through exports or updates. A site keeps its own `IMPLEMENTATION_STATUS.md`.
