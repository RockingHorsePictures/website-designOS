# Connect AI to this website

Your AI coding tool (Claude Code, or another agent using the same commands) connects to the **live website** over its normal address. The owner approves the connection in the admin. No passwords or database credentials are copied anywhere.

What the connection can do:

- **Always:** read the workspace: pages, records, settings and their approvals and locks.
- **Only while the owner allows AI edits** (Overview → **AI editing** → _Allow edits for 1 day / 7 days_): save drafts in the workspace and upload images. Every change is listed under **Changes by AI**, with Undo. Writes stay drafts: one that sets `_status` or `publishedAt` is refused, because a person saves and publishes.
- **Never:** save a Preview, publish, approve, unlock, change locked fields, delete, verify facts or manage people. Nothing an AI writes is visible to anyone until a person chooses **Save to Preview**, and nothing goes live until they **Publish to Live**.

## Connect (once per computer)

In the website's folder:

```sh
npm run ai:connect -- live https://your-site.com
```

It prints a link and a short code. The owner opens the link signed in as an administrator and **types the code** (a link never fills it in, so following a link someone else sent is not enough to connect their tool). The page shows where the request came from (IP address when the host reports it, browser or tool, how long ago) and warns when approving replaces the current connection. The owner chooses **Connect**, and the command finishes by itself. Every administrator is emailed when a connection is approved (when SMTP is set up; otherwise it is logged), with a reminder of how to disconnect it. The key is saved in `.designos/ai-live.json`, which Git ignores. Never print, commit or paste it.

Connecting again (for example from another computer) replaces the previous key, so only the most recently approved tool stays connected. A new connection starts read-only, even if the owner had allowed edits for the tool it replaces. Overview → AI editing → **Disconnect** revokes it at once.

This key is the only API key a site has. Nobody can create, change or read an API key through the admin or the API, and a key signs in only the live AI account. Changing that account's role, or disconnecting it, revokes its key.

```sh
npm run ai:check      # what the connection can do right now
npm run ai:context    # refresh .designos/ai-context.json (content, approvals, locks)
```

## Read and change content

Create a request file such as `.designos/request.json`:

```json
{ "action": "read", "collection": "services", "where": { "slug": { "equals": "film" } } }
```

```sh
npm run ai:request -- live .designos/request.json
```

To change a record, **read it first** and send its `updatedAt` as `expectedUpdatedAt`, with only the fields you are changing:

```json
{
  "action": "update",
  "collection": "services",
  "id": 12,
  "expectedUpdatedAt": "2026-10-01T15:04:05.123Z",
  "data": { "summary": "New summary" },
  "rationale": "Shortened the summary to one sentence, as the owner asked.",
  "batchId": "summaries-2026-10-01",
  "batchName": "Shorter summaries, 1 Oct"
}
```

Every write needs a **`rationale`**: one sentence saying why, which the owner reads in **Changes by AI** (the live site refuses writes without one). Give every write of one task the same **`batchId`** (1–100 letters, digits, `-` or `_`), so the owner sees the task together and can **Undo all** of it. The MCP tools use one batch per session unless you pass your own; with `npm run ai:request` to the live site, set `DESIGNOS_BATCH_ID` for a task's requests. A write without a batch is a batch of its own. Optionally give the batch a **`batchName`** (up to 120 characters, with a `batchId`), which the owner sees instead of the id. With `npm run ai:request`, set `DESIGNOS_BATCH_NAME`.

If someone saved the record after you read it, the write is refused. Read it again and reapply only your change, so a person's edit is never overwritten. Globals (`"global": "site-settings"`) work the same way.

- **New records:** `"action": "create"` with `data`.
- **Images:** `{ "action": "upload", "collection": "media", "file": "brand/team.jpg", "data": { "alt": "Our team outside the studio" }, "rationale": "Adds the team photo for the About page." }`. The file must be a JPEG, PNG, WebP or AVIF inside the website folder and under 4 MB. **SVG is refused**, because an SVG file can contain scripts: export it as PNG or WebP first.
  - **From a web address:** give `"url": "https://…/team.jpg"` instead of `"file"`: the address of the image itself, not the page it is on. The image is downloaded on your computer (never by the website's server), then uploaded like a file and the download removed. Only `https://` addresses on public websites are accepted, not this computer or a private network, and only real JPEG, PNG, WebP or AVIF images, judged by their content rather than the name. Use images you have the right to publish.
- **Media folders:** create one with `{ "action": "create", "collection": "payload-folders", "data": { "name": "Team photos", "folderType": ["media"] } }` (add `"folder": <id>` to nest it), rename it with an update, and move an image by updating the media record's `folder`. Only people delete folders.
- **Translations:** add `"locale": "fr"`.
- **Reads:** support `where`, `page` and `limit` (1–100 a page, default 100); the result says `totalDocs` and `hasNextPage`. Choose fields with `select` (`["title", "seo.title"]`; `id` and `updatedAt` always come back), order with `sort` (`"-updatedAt"`), and fill in related records with `depth` (0–3, default 0: ids only).
- **What a collection holds:** `{ "action": "describe", "collection": "services" }` returns a JSON Schema of its fields, the built-in collections and the site's own bespoke ones alike. Each field says whether the AI may set it (`x-ai-writable`: never sign-offs or approvals), whether a person can lock it (`x-lockable`), whether it is translated (`x-localized`) and which collection an id points to (`x-relation-to`). Add `"id"` to see each field's approval or lock on one record (`x-protection`); a locked field must not be changed. `{ "action": "describe" }` lists what can be described. Describing is a read: it works while AI edits are off.
- **Several changes at once:** `{ "action": "batch", "rationale": "…", "batchId": "…", "operations": [ { "action": "update", "collection": "services", "id": 12, "expectedUpdatedAt": "…", "data": { … } }, { "action": "create", "collection": "clients", "data": { … } } ] }`. Up to 25 creates and updates are written in one transaction: if any is refused (a lock, a newer edit, an invalid field), none is saved, and the error starts with the operation's number. Each is checked and logged like a single write, in the batch, with its own `rationale` if it has one. A retry with the same `requestId` applies nothing twice.

**Mistakes say what to fix.** A request that is not valid JSON, or not one JSON object, is refused with a 400 saying so. When a record is invalid, the error lists every field with its path, for example `The composition is invalid. (composition.content.0.props.mode: Invalid option…)`, and the live site also returns them as `issues: [{ "path", "message" }]`. A page or reusable-block composition is checked in full before it is written, so every problem comes back at once, not only the first. `local` gives the same detail.

When AI edits are switched off, writes are refused with a message. Send the owner the change to make, or ask them to allow edits.

**Every AI change goes through this bridge.** The site refuses changes the AI account makes any other way: Payload's REST or GraphQL API, restoring a version, duplicating, or the admin's own save routes. Each write is one database transaction: the freshness check, the change and its entry in **Changes by AI** succeed or fail together, so nothing changes without a record that can be undone. To the live site, `npm run ai:request` adds a `requestId` to every write and retries after a timeout or temporary error. If a request was already applied, the site returns the record as it is now instead of applying it twice. You can set your own `"requestId"` (8–100 letters, digits, `-` or `_`) to make a retry of the same JSON file safe.

## MCP tools

In Claude Code the same connection is available as MCP tools (`designos_check`, `designos_context`, `cms_read`, `describe_collection`, `cms_write`, `cms_batch`, `cms_upload_image`, `preview_page`, `site_health`, `list_sections`, `validate_composition`, `audit_site`); see docs/AI_TOOLKIT.md. Use `environment: "live"`.

## Local development and other profiles

- **Local:** a `.env` labelled `SITE_ENV=local` and `DATABASE_ENV=local` appears as the `local` environment (run `npm run ai:connect` once). Use it to try out new section designs before their code is merged. The live site can only use sections whose code is live.
- **Older installer sites:** sites made with the guided installer before 1.0 may also have `production` (read-only) and `installer-preview-db` database profiles from `.env.production.local` and `.env.preview.local`. `installer-preview-db` is the separate database Vercel preview deployments use, not the site Preview. It was called `preview` before 1.0, and that name still works. These profiles still work, but the `live` connection is preferred: it needs no database credentials on your computer. Write to `installer-preview-db` only when the owner asks. Once `live` works, the production profile's environment file can be deleted. Sites made with the 1.0 installer have no `installer-preview-db`: each code preview has its own throwaway copy of the live database.
- **Code previews** are read-only throwaway copies; never write there.

## Browser chat, another computer or cloud coding

From the admin dashboard, expand **Build your website with AI** and download the instructions and **website context** to attach to a chat. The context contains no credentials, but includes unpublished content, so share it deliberately. It is a dated snapshot, not a live connection, and grants no write access.

On another computer, clone the repository, run `npm ci`, then `npm run ai:connect -- live https://your-site.com` and have the owner approve it. A cloud coding environment can do the same if it can reach the site. Never copy another site's keys or database credentials.

## If a check fails

- **No CMS connection found:** run `npm run ai:connect -- live https://your-site.com`.
- **"This AI connection is not valid any more":** its key expired (keys last 90 days; an administrator can **Renew** it under Overview → AI editing), or it was disconnected or replaced. After a disconnect, connect again and ask the owner to approve.
- **"AI edits are switched off":** the owner allows them from Overview → AI editing, or you send the change for them to make.
- **"This changed since you read it":** read the record again and reapply only your change.
- **Locked field:** ask the owner to unlock it under Approvals & locks, and to relock it after review. Never work around a lock.
- **Image too large:** resize below 4 MB and upload again.
