# Design OS fleet

One private GitHub repository that keeps an eye on every Design OS site you run. Every 10 minutes
a scheduled workflow:

- checks each site is up;
- reads each site's **signed status**: Design OS version, deployment, database, migrations, latest health check and last backup;
- lists each site's open Design OS update pull requests and its last Production deployment;
- writes `STATUS.md`, a table of every site;
- opens an issue labelled `fleet` for each site with a problem (GitHub emails you), and closes it when the problem goes.

A second workflow, **Fleet update**, starts every site's update workflow at once, for an urgent security release. Each site's owner still reviews and merges its pull request.

Nothing here can change a site. The fleet can read a site's status and start its update workflow. Nothing else.

## How the signing works

- The fleet signs each request with its private key. Each site holds only the fleet's **public** key (`DESIGNOS_FLEET_PUBLIC_KEY`).
- Without that key, or without a valid signature, a site answers only `{"ok": true}` (whether it and its database are up). That is all an uptime check needs, and it tells nobody which version the site runs.
- The site signs its answer with a key derived from its own signing secret, so there is nothing new to store on the site.
- The first signed answer records the site's public key in `keys.json`. Every later answer must match it. If a site's signing secret is rotated, the check says so; put the new `publicKey` in `sites.json` once you have confirmed it.
- A request is accepted for five minutes, and the answer repeats the request's time, so neither can be replayed.

## Set up

1. **Make the repository.** In a Design OS checkout, run `node fleet/init.mjs ../design-os-fleet`. Create a **private** repository on GitHub and push that folder to it.
2. **Make the fleet's keys.** In the new folder, run `node keys.mjs`. It prints the public key and writes the private key to `fleet-private-key.txt`, which only you can read. In the repository's **Settings → Secrets and variables → Actions**, add a secret named `FLEET_PRIVATE_KEY` containing that file's text. Then delete the file.
3. **Give each site the public key.** In each site's Vercel project, go to **Settings → Environment Variables** and add `DESIGNOS_FLEET_PUBLIC_KEY` with the public key, for **Production**. Redeploy.
4. **Let the fleet read the sites' repositories.** Make a fine-grained personal access token, limited to the sites' repositories, with:
   - **Pull requests: read**, **Deployments: read** and **Metadata: read**;
   - **Actions: write**, only if you will use Fleet update.

   Save it as the secret `FLEET_GITHUB_TOKEN`.

5. **List your sites** in `sites.json`: each needs a `name`, its live `url`, and its `repo` (`owner/name`). Commit.
6. Run **Actions → Fleet check → Run workflow** once, and read `STATUS.md`.

## What counts as a problem

| Problem    | Meaning                                                                                 |
| ---------- | --------------------------------------------------------------------------------------- |
| Down       | No answer, or an error, from `/api/status`.                                             |
| Database   | The site answers but cannot reach its database.                                         |
| Unsigned   | The site answers only whether it is up: it has no `DESIGNOS_FLEET_PUBLIC_KEY` (step 3). |
| Signature  | The answer's signature does not match the site's key, or the key has changed.           |
| Migrations | The deployed code has migrations the database has not applied.                          |
| Health     | No health check in two days, or the last one found blockers.                            |
| Backup     | No backup in two days (sites with automated backups).                                   |
| Version    | A newer Design OS release exists (the site's update pull request will bring it).        |
| Repository | The site's repository could not be read (check `FLEET_GITHUB_TOKEN`).                   |

GitHub sometimes starts scheduled workflows a few minutes late, so an outage can take 10–20
minutes to raise an issue.

## Urgent updates

Actions → **Fleet update** → Run workflow. Leave "sites" empty for every site, or list names
from `sites.json`, comma-separated. Each site's own "Design OS update" workflow then opens its
update pull request.
