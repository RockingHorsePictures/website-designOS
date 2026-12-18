# Testing

How Design OS and each site built on it are checked. The README lists every command; CI runs them on a disposable database.

## What each kind of test is for

| Folder                                 | Command                                                 | What it checks                                                                                                                                               | On a site  |
| -------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| `tests/unit/`, `src/site/**/*.test.ts` | `npm test`                                              | Rules and helpers, without a server                                                                                                                          | Keep       |
| `tests/contract/`                      | `npm run test:contract`                                 | Every section on the contract fixture page: WCAG 2.2 AA, keyboard order, reduced motion, phone widths ([SECTIONS.md](SECTIONS.md#the-contract-fixture-page)) | Keep       |
| `tests/e2e/`                           | `npm run test:e2e`                                      | Design OS's own features, mostly against the starter's demo content                                                                                          | May delete |
| `tests/performance/`                   | `npm run test:performance`                              | Lighthouse budgets and a load smoke test ([ARCHITECTURE.md](ARCHITECTURE.md#performance-budgets-and-load))                                                   | Keep       |
| `scripts/test-*.ts`                    | `npm run test:integration` and the others in the README | Publishing, releases, security, AI tools and the installer, against the database                                                                             | Keep       |

`npm run test:e2e` runs the contract tests too, so CI covers both. Shared sign-in and test helpers are in `tests/support/`.

## The owner's tasks

[EDITOR_GUIDE.md](../EDITOR_GUIDE.md) promises an owner can do everything in it without code or AI. These browser tests do each task the way a person does, in the admin:

| Guide section             | Specs                                                                                                                                                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview                  | `platform`, `command-palette`, `activity`, `find-replace`, `tour`, `notifications`                                                                                                                                                        |
| Save, preview and publish | `status-bar`, `publishing`, `scheduled-publish`, `coming-soon`, `preview-comments`, `page-awareness`, `preview-page`, `one-save`                                                                                                          |
| Rolling back              | `release-history` (Restore Live, Make this the Preview), `owner-tasks` (a record's **Versions**)                                                                                                                                          |
| Pages and the composer    | `add-panel`, `owner-tasks` (move, duplicate, delete), `appearance`, `rich-text`, `link-picker`, `video-dates`, `composer-header`, `validation-errors`, `stale-composer`, `composition-repair`, `slugs`, `navigation-menus`                |
| Ordering lists            | `ordering`                                                                                                                                                                                                                                |
| Importing content         | `content-import`                                                                                                                                                                                                                          |
| Blog                      | `blog`, `calendar`                                                                                                                                                                                                                        |
| Forms and enquiries       | `form-keys`, `enquiry-tools`, `enquiry-answers`, `enquiries`                                                                                                                                                                              |
| Languages                 | `owner-tasks` (adding one), `translation-behind`, `interface-text`                                                                                                                                                                        |
| Your brand                | `typography`, `contrast`, `dark-mode`, `brand-assets`, `scripts`, `owner-tasks` (announcement bar, page-not-found message), `large-uploads`, `media-picker`, `replace-image`, `media`, `per-use-images`, `alt-text`, `media-descriptions` |
| Approvals and locks       | `locks`, `section-locks`                                                                                                                                                                                                                  |
| Search and visibility     | `page-score`, `health-history`, `strategy`, `search-preview`, `citations`, `freshness`                                                                                                                                                    |
| Team and sign-in          | `invitation`, `owner-tasks` (an administrator; your own password), `roles`, `two-factor`, `sessions`, `audit-log`, `security-alerts`                                                                                                      |

Some tests set an ordinary form field through the API the form itself uses, to keep the test short, and then check what the person sees: a page's parent or password, a section's schedule or animation, a post's authors, archiving an enquiry. A new owner task needs a line here and a spec that does it in the admin.

## Cleaning up after a browser test

Browser tests import `test` and `expect` from `tests/support/test.ts`. It is Playwright's `test` plus an `undo` fixture.

- **Register right away.** As soon as a test changes something (makes a record, changes a setting, opens a page), it registers how to put it back:

  ```ts
  test('…', async ({ page, undo }) => {
    const id = (await (await page.request.post('/api/pages', { headers, data })).json()).doc.id
    undo(() => page.request.delete(`/api/pages/${id}`, { headers }))
    // …
  })
  ```

- **After the test,** pass or fail, the steps run newest first, so a later change is undone before what it relies on.
- **Failures:** a step that fails doesn't stop the others, and the test then fails with every error.
- **Keep it inline only when the test depends on it.** If the test checks the result of putting something back (a deleted page that must then return 404), the restore is a step of the test. Closing a database client or a page used inside one loop or helper also stays where it is.

## Integration tests

`scripts/test-*.ts` and `scripts/integration.ts` run on Node's own test runner (`node --import tsx --test --test-force-exit --test-timeout=300000 --test-reporter=spec`), against the database in `DATABASE_URL`. They need a disposable database, never a real site's.

- **One `test()` per check.** Each is named for what it proves, and the run reports each one, so one failure no longer hides the checks after it.
- **Order:** the checks in a file run in order. A later check can use what an earlier one made, kept in a variable at the top of the file.
- **Setup and cleanup:** setup runs at the top of the file. Cleanup goes in `after()`, which runs whether the checks pass or fail, and ends with `payload.destroy()`.
- **Exiting:** `--test-force-exit` ends the run once the checks finish, because Payload keeps database connections open. `--test-timeout` fails a check or hook that runs over 5 minutes, so a stuck one (such as a lock never released) fails instead of hanging.
- **Failures:** a failing check is listed by name at the end, and the run exits with an error.

To run one file on its own, use its `npm run test:<name>` script. After a deliberate change to who can do what, `npm run test:access:update` rewrites the access snapshot (`tests/security/access-matrix.json`) for review with the change.

## Upgrade rehearsal

Only in the Design OS repository. For every release since v0.4.0, `rehearsal/run.mjs` makes a website from that release, with its own collection, section, migration and content. It then updates the site to the current commit with the current updater, and checks the result: the migrations, the schema, the content (unchanged), Live, the build and the contract tests. It runs weekly in CI and on pull requests that change the updater, migrations or dependencies. [rehearsal/README.md](../rehearsal/README.md) says how it works and what a failure means.

## Coverage

In the Design OS repository, CI checks that the tests reach everything there is:

- every route;
- every collection and global (Payload's own `payload-*` ones are Payload's to test);
- every section;
- every AI tool.

While `DESIGNOS_COVERAGE_FILE` names a file, each test run notes there what it reaches (`src/lib/test-coverage.ts`):

- the route that served each request, after the proxy's rewrites;
- each operation on a collection or global, whether through the API, the admin, the AI bridge or Payload's local API;
- each section rendered;
- each AI tool called.

Setting up (migrate, seed) and the build don't count.

At the end, `npm run test:coverage` compares that record with everything there is. The routes come from the build, the collections and globals from the Payload config, the sections from the registry, and the AI tools from `scripts/mcp.mjs`. Anything no test reached fails the check. The exceptions are the items in `tests/coverage-exceptions.json`, each with the reason no test can reach it.

An exception for something now reached fails the check too, as does one for something that's gone, so the list stays true. The report (`test-results/coverage.md`, and the CI job's summary) lists everything, with the methods or operations seen.

To run it locally: start the server with `DESIGNOS_COVERAGE_FILE` set, run the tests with the same setting, then `npm run test:coverage`.

## Contract tests

Contract tests hold for every site, whatever its design and content. They make the records they show, with fixed words, and remove them at the end. A run that stopped early is cleaned up by the next one. They never rely on the starter's demo pages, posts or services.

A new section joins them by having an `example` (and `variants` for each look), which puts it on the fixture page. A unit test fails if a registered section is missing from the fixture.

## Starter tests on a site

The browser tests in `tests/e2e/` check Design OS itself, and many expect the starter's demo content ("Demo service 1", the seeded pages). On a site whose content has replaced the demo, they fail for that reason alone. A site may delete them and keep the contract tests:

1. Delete the folder: `tests/e2e/`.
2. Declare it in `designos-overrides.json`, so updates don't bring it back:

   ```json
   {
     "owned": [],
     "deleted": [
       { "path": "tests/e2e/", "reason": "Starter tests; this site keeps the contract tests" }
     ]
   }
   ```

3. Run `npm run test:contract` where CI ran `npm run test:e2e`.

A site can delete single files the same way, and add its own browser tests in `tests/contract/` or a folder of its own.

The visual test (`tests/e2e/visual.spec.ts`) compares against reviewed screenshots. Design OS's own show its base look and never reach a site. Until a site makes its own, the test is skipped ([SECTIONS.md](SECTIONS.md#the-contract-fixture-page)).
