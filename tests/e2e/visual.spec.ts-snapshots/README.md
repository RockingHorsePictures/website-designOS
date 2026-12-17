# Reviewed screenshots

The pictures `tests/e2e/visual.spec.ts` compares against: the contract fixture and each record
template at 390, 768 and 1440px, made on Linux, where CI runs the browser tests.

After an intended visual change, CI fails and its test evidence holds the new picture
(`*-actual.png`) beside the old one and the difference. Look at them, then copy the new picture
over the one here. A picture missing here is written to this folder in the evidence instead.
On Linux, `npx playwright test tests/e2e/visual.spec.ts --update-snapshots` rewrites them all.
