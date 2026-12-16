# Moving a site's own code into `src/site`

Design OS updates never touch `src/site/`. Some older sites also changed Design OS's own files in the
**customisation roots** listed in `designos-release.json`:

- `src/components/sections`
- `src/components/site`
- `src/styles/proof.css`
- `src/editor/registry`
- `src/public-site/layout.tsx` (until 0.9, `src/app/(frontend)/layout.tsx`)

Updates merge changes there, and a conflict keeps both versions for someone to review. That still works in 1.0. A later release will narrow the roots to `src/site` and `.claude`. After that, edits left in the old places show up in update pull requests as undeclared core changes. Move them before then. This guide says where each kind of change goes.

**Changed `src/app/(frontend)/layout.tsx`?** Release 0.9 removes it: the public site's layout and pages now live in `src/public-site/`, shared by cached Live pages (`src/app/(site)`) and pages rendered per request (`src/app/(draft)`). The update pull request marks your old layout as a conflict. Move what it added into `src/site/layout.tsx` (step 2), then delete the old file and its `.designos-upstream` marker.

## 1. Find what the site changed

Do this on a branch, never on `main`.

```bash
git remote add designos https://github.com/RockingHorsePictures/website-designOS.git  # once
git fetch designos --tags
git diff v0.8.1 -- src/components/sections src/components/site src/styles/proof.css \
  src/editor/registry "src/app/(frontend)/layout.tsx" src/public-site/layout.tsx
```

- **Choosing the tag:** use the version in your `designos-release.json` in place of `v0.8.1`. Your last update pull request also lists these changes.
- **What to move:** only what your site added or changed.

## 2. Move each change

| What you changed                                                                                     | Where it goes now                                                    |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| The header, footer or page frame (`src/components/site/SiteFrame.tsx`, `SiteChrome.tsx` and similar) | `src/site/layout.tsx`: `Header`, `Footer`, `beforeMain`, `afterMain` |
| Styles in `src/styles/proof.css`                                                                     | `src/site/styles.css` (loaded after Design OS's styles)              |
| A section you **added** to `src/editor/registry` / `src/components/sections`                         | `src/site/sections/` with the **same `type`**                        |
| How a Design OS section **looks** (CSS only)                                                         | `src/site/styles.css`                                                |
| How a Design OS section **works** (markup, fields, props)                                            | A new site section with its **own `type`**                           |
| Extra regions or markup in the site layout (`src/public-site/layout.tsx`, formerly `(frontend)`)     | `beforeMain` / `afterMain` in `src/site/layout.tsx`                  |
| Anything that can't move yet (for example tags in `<head>`)                                          | Keep it, and declare the file in `designos-overrides.json`           |

### The header, footer and frame

Write your header and footer as components in `src/site/layout.tsx`. Each receives the site settings, the navigation, the language and the language links (`SiteChromeProps`).

- **Menus:** use `menuOf(item)` and `linkTarget(link)` from `src/lib/navigation.ts`, so editors' menu choices keep working.
- **Then:** put Design OS's file back as it was (`git checkout v0.8.1 -- <file>`). Anything you leave out of `siteLayout` uses Design OS's own.

### Styles

Move your rules into `src/site/styles.css`, then restore `proof.css`.

- **Theme tokens:** use them (`var(--color-*)`), so editors' colour and font choices still apply.
- **Selectors:** because the file loads after Design OS's, the same selectors win without `!important`.

### A section your site added

Give it the **same `type`** it has now, so every page that uses it keeps working with no content change.

1. Add its stored shape to `src/site/sections/schemas.ts` with `defineSectionSchema`, keeping the type, `version` and props exactly as they are.
2. Add its fields, renderer and any loader to `src/site/sections/index.ts` with `defineSection` (docs/SECTIONS.md, "A site's own sections").
3. In the same change, remove it from Design OS's registry and section files, restoring them to the release.

A unit test checks that the two lists agree, and the build refuses a `type` used twice.

### A Design OS section you changed

- **Looks only:** if only its look changed, move the CSS to `src/site/styles.css` and restore the file.
- **Behaviour changed** (different markup, extra fields or props): make it a site section with its **own `type`**, for example `StudioHero` for a changed `Hero`. Copy Design OS's renderer as a starting point if that helps.

Then move the pages over to the new type. Either way, Design OS's own section stays as the release has it.

- **By hand:** in the composer, add the new section, fill it in and remove the old one.
- **With AI:** your AI connection can swap each page's section for the new type, keeping the text and images (`npm run ai:request`, one batch per task, so the owner can Undo all). Check the pages in Preview before publishing.

### Files that can't move yet

Declare the file in `designos-overrides.json` with a reason. Updates then leave it alone, and the update pull request lists Design OS's changes to it for you to compare by hand.

```json
{
  "owned": [{ "path": "src/public-site/layout.tsx", "reason": "Analytics tag in <head>" }]
}
```

## 3. Check

Run these on the branch:

```bash
npm run typecheck && npm run lint && npx vitest run
npm run sections -- catalog          # your sections are listed, with their types
npm run check:content                # every stored page still validates
```

Then open a pull request. Its code Preview runs the content check against a copy of the live data. Open a few pages in that Preview and compare them with Live. When the diff from step 1 shows nothing left in the old roots (or only declared files), you're done.
