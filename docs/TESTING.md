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
