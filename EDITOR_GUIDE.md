# Your website workspace

Open **your-site.com/admin** and sign in, with Google if your administrator has set it up, or with your password. Everything happens here: editing, publishing, enquiries and your team. This is the only place you edit your website. Use the same address every time, whatever you're working on. The workspace has light and dark appearances, separate from your website's branding.

## Overview

The dashboard shows whether your site is live and up to date, your pages, posts and new enquiries, a **Getting started** checklist, recent edits and quick actions. **New page** creates a page (blank, from a simple starter, or from one of your templates) and opens it in the composer. Administrators can **Invite a teammate** here.

**Search** (top right, or **Ctrl K** / **⌘K** anywhere; on a phone, **Search and go to…** in the menu) finds anything on the site and takes you there:

- type a screen's name (**Theme**, **Enquiries**, **Navigation**) to go to it, or **New page** / **New blog post** to start one;
- type two or more letters to search the text of every page, post, service, case study, team member, client, reusable block, form, fact, redirect, image and enquiry, and the navigation and Site Settings, including words inside page sections and saved changes not yet in Preview.

Search shows only what you can open (contributors and reviewers don't see enquiries, for example) and searches the language you're editing. Use ↑ and ↓ to choose, **Enter** to open and **Esc** to close.

**Activity** (in the menu, for editors and administrators) lists every change people make to the site's content and settings, newest first: who changed what, when, and what each field said before and after. It includes approvals and locks, and settings such as the navigation. Choose a person to see only their changes. Each record has an **Activity** button beside **Save** that shows only that record's history (on a phone, use Activity in the menu). Passwords show as "changed (not shown)". Changes made by AI are under **Changes by AI**, where they can be undone; enquiries and accounts aren't listed. To put a record back as it was, open it and use **Versions**. Entries are kept for 12 months.

**Find and replace** (in the menu, or search for it) changes a word or phrase everywhere at once, for example a renamed product:

1. Enter what to find and what to replace it with. Tick **Match case** or **Whole words only** if you need to.
2. **Find** lists every record that uses it, with a before and after for each field. Untick any record you want to leave.
3. **Replace in … records** asks you to confirm, then saves the changes to your workspace. They reach the site with your next Preview and Live.

It changes only words people read: titles, text, rich text and the text in page sections, in pages, posts, services, case studies, team, clients, reusable blocks, forms, image descriptions, the navigation and Site Settings, in the language you're editing. Web addresses, slugs, links and email addresses never change. Neither do enquiries, approved facts or redirects. Locked fields and sections are listed but left as they are; unlock them first if they should change. A record someone saved after you pressed **Find** is skipped, so search again. Each change keeps the record's history (**Versions**), and the run is recorded in the audit log. Contributors can use it too; their changes need an editor's approval as usual. Reviewers can't.

**Help** (the **?** at the top right; on a phone, **Help for this screen** in the menu) explains the screen you're on and what to do there. **Take the tour** replays the one-minute tour that starts the first time someone signs in: the Edits ▸ Preview ▸ Live bar, the menu, Search, the bell, approvals and locks, and Help itself. **Skip tour** or **Esc** ends it at any step, and it doesn't start again. The tour doesn't block the screen, so you can keep working while it's open.

The **bell** at the top right shows what happened while you were away, from the last 30 days, with a count of what's new since you last opened it. Each item opens the record it is about. It lists:

- new enquiries (not spam), for editors and administrators;
- requests to unlock content, for whoever can unlock;
- changes made by AI to review, for editors and administrators;
- other people's publishing and approvals, for everyone.

Your own actions aren't listed. Notifications are only shown here; they send no emails. Enquiry emails are set per form.

## Save, preview and publish

Nothing you edit reaches visitors until you publish the whole site:

1. Edit pages, posts, settings, colours, fonts, logos or navigation. Every screen has one **Save** button (Ctrl/⌘ + S), and saved edits stay private to your workspace.
2. The bar at the top of every admin screen shows where your site stands, for example _3 edits not in Preview ▸ Preview v8 (2 h ago) ▸ Live v7 (3 d ago)_. **What changed** lists each page, setting, image or menu that differs, field by field, from your edits to Preview and from Preview to Live, including anything deleted.
3. Choose **Save to Preview** in that bar. This captures the whole saved workspace as a fixed version. Unsaved form changes are left out.
4. Open **View Preview**. Preview is private and hidden from search engines. People signed in to your admin can see it. To show it to anyone else, use **Who can see Preview → Create share link** on Overview and send them the link. It works for 1, 7 (the default) or 30 days, until an administrator chooses **Revoke all share links**. Administrators can make Preview public instead. Later edits don't change Preview until you save another one.
5. Choose **Publish to Live**, then **Publish now**. Exactly the version you reviewed goes live. **View Live** opens the public site.

   **Publish later:** instead of **Publish now**, pick a date and time and choose **Publish later**. The bar shows when it goes live, with **Cancel scheduled publish**. Exactly the Preview you reviewed goes live then. If you publish, restore or unpublish by hand before that time, the schedule is cancelled, because it was made for the site as it was. Your site needs a scheduler for this; whoever hosts it sets that up once (docs/OPERATIONS.md, "Scheduled publishing"). If it isn't set up, the bar tells you once the time has passed.

6. **Unpublish site** on Overview shows **Coming soon** instead, keeping all content. Publish again whenever you're ready.

**Comments on the Preview.** Anyone signed in to the admin, reviewers included, can comment on a Preview page: choose **Comments** in the bar at the bottom of the page. To point at particular words, select them before opening Comments and they are quoted. Each comment shows who wrote it, when, and which Preview version it was about. **Resolve** it once it's dealt with (the author or anyone who edits can; **Reopen** brings it back). Only its author or an administrator can delete it. **Preview comments** in the menu lists every comment on the site, open or resolved, each linked to its page. Comments are never shown to visitors, people with a share link, or your AI connection.

**Release history** on Overview keeps every version you've saved to Preview, newest first, with who saved it, when, and which is the Preview and which is Live. **Make this the Preview** brings an earlier version back to check or share. **Restore Live to vN** puts it back on the live site at once, which is how to undo a publish. Nothing is deleted, so you can always go forward again, and your current edits aren't affected.

If **Save to Preview** finds pages that can't be released yet, it lists every one, linked, with what to fix.

**Each page knows where it stands.** Lists of pages, posts, case studies and services have a **Live** column: _Changed since Live_ or _Not on Live yet_. Each one's edit screen has an **On the site** box with **Open in Preview**, **Open on Live** and, for pages, **Edit this page in the composer**. The composer has the same Preview and Live links. On the site itself, Preview included, people signed in to the admin see a small bar with **Edit this page**. Visitors never see it.

New sites show Coming soon until first published. Unsaved changes (including in the composer) are not part of a Preview, so save first. Design OS updates never overwrite your content; they can change how the site looks, which is why each update is reviewed on its own preview before it goes live (see [docs/DEPLOY.md](docs/DEPLOY.md#updates)).

Two kinds of preview, both on your normal address:

- **Page preview**: the **Preview** and **Side-by-side view** buttons on a page show just that page as saved, only to you (at `/workspace-preview`).
- **Site Preview**: the whole site as a fixed version (at `/preview`), created with **Save to Preview**. It is private, apart from people you send a share link to.

### Code previews are different

When your website's code changes (a new design from your AI, or a Design OS update), Vercel builds a **code preview** at its own random address and links it from the pull request on GitHub.

- **What it's for:** it shows the code change working, with a dark **Code preview** banner across the top.
- **Read-only:** it runs on a throwaway copy of your content, so nothing can be saved there.
- **Making the change live:** merge the pull request on GitHub.
- **After merging:** if the change adds new sections, place and fill them in your normal admin, then **Save to Preview** and **Publish to Live** as usual.

**Code is separate.** Content and code take different paths and never move together. Content (text, images, pages, order, settings) is edited in the live site's admin, saved to Preview, then published to Live. Code (designs, new sections, Design OS updates) goes through a pull request. Vercel builds it as a read-only **code preview** on a throwaway copy of the content, and merging the pull request makes it live. Merging never changes content, and publishing never changes code.

```
Content:  live site's admin  ──▶  Save to Preview  ──▶  Publish to Live
Code:     pull request  ──▶  code preview (read-only)  ──▶  merge
```

## Pages and the composer

**Open page composer** (or **New page** on Overview) opens the visual editor:

- Add sections from the left panel, drag to reorder, and edit each section's fields on the right. Preview at mobile, tablet and desktop sizes. Press **Save** (or Ctrl/⌘ + S).
- Your website's own sections appear alongside the base set, including hero, introduction, text, text and image, image, gallery, video, embed (maps, booking calendars, forms and more), feature list, steps, pricing, figures, testimonials, client logos, key answer, summary, comparison table, questions and answers, citations and sources, services, team, case studies, blog posts, form, call to action and contact.
- **If someone else saved first.** When the page was saved in another window or browser after you opened it, **Save** does not overwrite it. Instead it offers **Keep mine (replace theirs)** or **Load theirs (discard mine)**, and your changes stay on screen until you choose.
- **Unsaved changes are kept in this browser.** If the tab closes or the browser crashes before you save, the composer offers **Restore my changes** next time you open that page in that language. If someone saved since, you are asked again before theirs is replaced. The copy is removed when you save or choose **Discard them**, and is forgotten after a week. On a shared computer, save or discard before you leave.
- **Page settings and the composer don't overwrite each other.** Saving Page settings that were open before a composer save keeps the newer sections (and approvals).
- **If a page needs repair.** After an update, an import or restoring an old version, a page's sections may no longer match what the website accepts. The composer then shows what needs repair instead of opening. Each failing section is named, with the reason. **Repair** puts only the listed settings back to their starting values; **Remove this section** takes out just that one. Nothing is saved until you choose **Save and open the composer**, and every other section stays exactly as it was.
- **Columns** hold other sections side by side. Your site's design may add other sections that hold sections too, such as tabs. Sections can sit inside each other up to three levels deep (for example tabs › columns › a section); the composer says so if you go deeper when you save. Columns can't go directly inside columns. **Reusable block** shows a group of sections you manage once under **Reusable blocks**, such as a call to action used on many pages.
- **Schedule** (any section): show it only **from** a date and time, **until** one, or both, such as an offer that ends on Friday or an announcement that appears on launch day. Times are in your own time zone. The composer keeps showing the section, with a note saying when visitors see it. On the site, it appears and disappears on time once the page is published (the site needs its scheduler set up, as for scheduled publishing; otherwise it can be up to an hour late). Search and the page's structured data leave it out while it's hidden. **Site health** suggests removing a section whose schedule has ended.
- Each section can have an **Entrance animation**: Fade, Rise, Zoom or Slide; **One part after another**, which brings in the section's parts in turn; or **Rise with scrolling**, which follows the visitor's scrolling. Visitors who prefer reduced motion never see it.
- **Appearance** sets a section's **Background** (for example a panel colour, inverted, or the accent colour), its **Spacing** (compact, normal or spacious), and **Show on**: all screens, phones only, or tablets and larger only. The choices come from your site's design, and text stays readable on every background. In the composer, a section shown only on some screens keeps a dashed outline so you can still edit it; use **Preview page** at phone and desktop width to see each.
- Text fields use simple formatting:

  ```text
  A paragraph. Leave a blank line for the next one.

  ## A subheading

  - A bullet point
  - **Bold words** and a [link to a page](/about)
  ```

- Sections showing services, case studies, people, clients or posts use those records, so edit the record once and every page updates. Link figures and testimonials to an **Approved Fact**.
- **Page header → Hide** lets the first section act as the page title: a Hero, or one of your site's own opening sections.

Every page has a title, a web address (slug) and a summary. The web address is made from the title as you type it ("Café & Bar" becomes `cafe-and-bar`). Type your own to change it. An existing page keeps its address when you rename it. **Duplicate** gives the copy the next free address, such as `about-copy`. The summary is one or two sentences for search results and page lists. A new page starts without one, and the quality check asks for it before the page goes to Preview. On **Team** records, **Active** decides whether a person appears on the site. Add new pages to **Navigation** so visitors can find them. The quickest way is **Add to navigation** on the **New page** screen, which puts the page at the end of the main menu or the footer. In **Navigation**, **Choose a page…** fills in a link's address. A main-menu link can open a dropdown of links, or a mega menu of titled columns. On the site, the menu shows visitors where they are: the link to the page they're on, and the main-menu item it sits under, are marked. On phones the menu folds behind a **Menu** button. Tick **Open in a new tab** only for other websites or documents. In any list (menu links, form fields, questions, credits) each row is named after its own text, so you can find a row without opening it. Changing the web address of a saved page, service, project or post creates a redirect from the old address, which goes live with your next release, so old links keep working. **Include in site releases** leaves a page out of the next Preview without deleting it.

**Parent page** (in the sidebar) puts a page under another: its address becomes the parent's address followed by its own, such as `/about/team`, and its breadcrumb runs through the parent. Pages can be nested up to eight deep. A page can't sit under itself, one of its own pages, or the home page. Moving a page (choosing another parent, or none) moves the pages under it too, and once the move is saved to Preview, their old addresses redirect to the new ones. Each web address is still used once across all pages, so two pages can't both be called `pricing` even under different parents. Names the site keeps for itself at the top (such as `blog` or `search`) are fine for a page under another.

- **Page template**: tick this on a page to make it a starting point for new pages. Templates are never published.
- **Password protected**: visitors must enter the page password (set it on the page) to see it. Useful for client previews or private information. Protected pages are hidden from search engines, search results and feeds.

## Ordering lists

Pages, services, case studies, team, blog posts, categories and clients each have a **custom order**:

- **Drag** rows by the handle on the left of the list. Lists open in the custom order. If you've sorted by another column, click the **Order** column heading to get the handles back.
- **Or type a Position** on the record's edit screen (right-hand side): 1 is first. A number past the end moves it to the end.
- New records join the end.

Where each kind of record appears on the site, **Site Settings → Listing order** chooses how it's ordered: **Custom order**, **Newest first**, **Oldest first**, **A to Z** or **Z to A**. By default, blog posts are newest first, clients A to Z, and everything else follows your custom order. List sections in the composer (Services, Team, Client logos, Selected case studies, Blog posts) have their own **Order** option, which can override Site Settings for that section. Records you choose by hand in a section keep the order you picked them in, and **Latest** always means newest first.

As with any change, the new order shows on the site after your next **Save to Preview** and **Publish to Live**.

## AI editing

Your AI coding tool can work on your content directly, as drafts in this workspace, so you never upload files or copy and paste.

1. **Connect it once.** In your website's folder, ask your AI to run `npm run ai:connect -- live <your address>`. Open the link it shows, check the code matches, and choose **Connect**.
2. **Allow edits when you want them.** On **Overview → AI editing**, choose **Allow edits for 1 day** or **7 days**. The rest of the time your AI can read your site but not change it. **Turn off** stops edits at once, and **Disconnect** removes the connection. Only an administrator can allow, turn off or disconnect.
3. **Review what changed.** **Changes by AI since your last Preview** lists each record your AI added or changed, and which fields. **Review all changes by AI** (also in the menu) shows every change with the AI's reason for it and what each field said before and after, grouped by task: **Undo all** undoes a whole task at once, and the Overview's **Undo all** undoes everything since your last Preview. Open one to check it, or choose **Undo**. Undoing something your AI added removes it, so you're asked to confirm first. Undo puts back what was there before, except fields you've changed yourself since, which are kept. Undoing something your AI _added_ deletes it, so it is refused once someone has edited it since, or while it is still used on the site (for example an image in a section, in any of your languages). The message says where: remove it from there first, or delete the record yourself if it should go.
4. **Share and publish as usual.** Nothing your AI writes is visible to anyone until you **Save to Preview** (share it with a share link), and nothing goes live until you **Publish to Live**.

Your AI can't save a Preview, publish, approve, unlock, change locked fields, delete or manage people. If you and your AI edit the same record, its save is refused until it re-reads your version, so your edits are never overwritten.

### Optimise

When the site's AI is on, **Overview → Optimise** (administrators and editors) lists the fixes it can make:

- image descriptions;
- search titles and descriptions that are missing, too short, too long or repeated;
- FAQ answers to the questions clients ask (Search Strategy) that no page answers, written only from Approved Facts;
- related links for services, case studies and posts that have none.

Choose **Fix up to 25**, or **Fix everything**. You see each fix as it lands, and you can **Stop** at any time.

- **Pauses:** if the AI's daily limit or budget is reached, the run pauses. **Continue** picks it up later.
- **Review:** everything goes into one named batch of drafts, such as "Optimise, 17 Dec 2026". Open **Review “<run name>” in Changes by AI** to keep or undo each fix, or **Undo all** of it.
- **Publish:** then **Save to Preview** and **Publish to Live** as usual. Optimise never publishes.
- **Fixes it skips:** a fix someone has already made since the run started, and a question no Approved Fact can answer. For those, add the fact or write the answer yourself.

## Importing content

Administrators can bring in a **content bundle**: a single `.zip` with pages, records, settings and images, usually made by your AI from the copy of the site it designed (`npm run content:export`).

1. On **Overview**, choose **Import content** and pick the bundle.
2. Check the summary: what will be **new** and what will be **updated** (records with the same web address, name or file). Choose whether to also import site settings, navigation and theme, and whether to remove demo content.
3. Choose **Import into workspace** and keep the window open until it finishes.

Imported content goes into your workspace, not the live site. Links between records are reconnected, and nothing is marked as approved, so review it first, then **Save to Preview** and **Publish to Live**. Importing the same or an updated bundle again updates what the first import created, and uploads again any image whose file is missing from storage. To keep records exactly as they are (for example after you've started editing them here), untick **Update records this site already has**: only new records are added and missing files re-uploaded. Page passwords and form webhook secrets aren't transferred, so set them again if you use them.

## Blog

**Blog posts** have a title, address, summary, image, body text, authors (from Team), categories and related posts. They appear at `/blog`, with a page per category, an RSS feed at `/blog/feed.xml`, and a **Blog posts** section you can add to any page. **Publication date shown** overrides the date displayed.

Each post shows its reading time (worked out from the body text) and its authors, linked to their pages. At the end are **Related posts**: the ones you chose, or else up to three recent posts from the same categories. Below those are links to the newer and older posts. The feed lists the 30 newest posts by date, with their full text, authors, categories and image, so feed readers can show the whole post.

Every **Team** member has a page at `/team/<web address>`, with their portrait, longer bio, links and the posts they wrote. The web address is made from their name; existing people got theirs when the site updated. People marked **Demo** have a page but it is hidden from search engines, and people who aren't **Active** have none.

In body text (posts, and the longer text of services and case studies), images you insert appear on the site. Links to another page, service, case study or post follow its address. If that content isn't on Live (or is left out of releases), the words show as plain text instead of a broken link.

**Calendar** (in the menu) shows a month of blog posts, each on the day it shows as published: its **Publication date shown**, or else when it first went live, or else when it was created (the calendar says which). Each says whether it is **On Live**, **Changed since Live** or **Not on Live yet**, and the day a **Publish later** is due shows when the site will publish. **Move** changes a post's Publication date shown to the day you pick (anyone who edits can do this; a locked date stays put). Like any change, it reaches visitors with your next Preview and Live. On a phone the calendar is a list of the days that have posts.

## Forms and enquiries

Build forms under **Enquiries → Forms**: add fields (text, email, phone, message, choice, checkbox, number, date, web address), mark required ones, and set the button label and thank-you message. Each field only needs a label. Its **Key**, the name its answers are stored under, is made from the label when you save. Changing the label later keeps the key, so earlier enquiries still line up. Place a form on a page with the **Form** section. Contact sections include a simple built-in form.

Submissions arrive under **Enquiries** (visible to editors and administrators, never to AI accounts). Mark them replied or archived, add internal notes, and delete ones you no longer need, because they contain personal data. Above the list, the status buttons show how many are **New**, **Replied**, **Archived** or **Spam**. **Download … as a spreadsheet (CSV)** saves the enquiries shown, one row each, with a column per question. Each download is recorded in the audit log, because it takes personal data out of the site. On an enquiry, **Reply by email** opens your own email app with their address and message ready, and **Mark as replied** updates its status. What the visitor sent can't be changed. Each enquiry shows its **Answers** under the questions the visitor was asked, with choices and ticks spelled out, even if you change the form later. **As received** holds exactly what was stored.

- **How long they're kept.** Enquiries are removed automatically after 12 months. An administrator can choose 3, 6, 24 or 36 months, or keep them until someone deletes them, in **Site Settings → Enquiries**. Say the period in your privacy policy.
- **Deleting someone's data.** When a person asks you to delete their data, choose **Delete a person's enquiries** above the list. Enter the address they used, check the number found, then delete. Every enquiry from that address goes for good.
- **Sites made before this change** remove nothing for 30 days after the update. Overview tells administrators how many enquiries will go and on what date.

Editors and administrators can set, per form (under **Delivery**, apart from the thank-you page):

- **Keep submissions under Enquiries**: on by default.
- **Email notifications**: needs email set up (see [docs/DEPLOY.md](docs/DEPLOY.md#5-email)). Contact-section enquiries go to `FORM_NOTIFY_EMAIL` when it is set, otherwise to the Site Settings email.
- **Webhook** (set by an administrator): sends each submission to Zapier, Make, Slack or a CRM, signed so the receiver can check it really came from your site, and when (see [docs/OPERATIONS.md](docs/OPERATIONS.md#email-and-enquiries)).
- **After sending, go to**: a thank-you page (above Delivery).

Spam is filtered with a hidden trap field and rate limits; stronger protection (Cloudflare Turnstile) can be switched on ([docs/DEPLOY.md](docs/DEPLOY.md#spam-protection-optional)).

## Languages

Add languages in **Site Settings → Additional languages**. A language selector then appears at the top of the admin: switch to it, and translate titles, text, sections and search fields. Anything not yet translated shows your main language. In the composer, use the language buttons in the top bar. A dot on a language, and **Behind English** while you edit it, means English changed after that translation was last saved (or it hasn't been translated yet). Saving the translation clears it. Translated pages live at `/<code>/…` (for example `/fr/about`), and search engines are told which pages are translations of each other.

The words that are the same on every page (**Search**, **Send**, **Page 2 of 5**, the cookie buttons, form error messages, and names read out by screen readers) come translated into every language. To change any of them for your site, open **Site Settings → Interface text**, choose the language and type your wording; clear the box to go back to the built-in one. Keep anything in `{curly brackets}` as it is: it is replaced by a value, such as the page number. Site health lists each language whose built-in wording hasn't been checked. Once a fluent speaker has read them through, tick **A fluent speaker has reviewed these phrases for this site**.

## Your brand

- **Theme tokens**: colours (use the swatch or a six-digit hex value) and fonts and weights; the sample updates as you edit. Each colour says what it's used for. **Contrast check** under the colours tests every pair the site puts together, such as text on the background and button text, against WCAG 2.2 AA (4.5:1 for text, 3:1 for form field borders), and updates as you change a colour. A pair marked **Too low** is hard for some visitors to read. **Site health** lists any that are too low.
- **Dark colours** (Theme tokens): set **Colour modes** to **Light and dark** to give the site a second set of colours. Visitors whose phone or computer is set to dark see them; everyone else sees the light ones, and a **Dark mode** switch in the header lets each visitor change it for their browser. The dark colours have their own contrast check. Leave it on **Light only** if the design is light only.
- **Font files**: upload WOFF2 or WOFF fonts you are licensed to use on this website (up to 2 MB each), then choose **Custom uploaded font** in Theme. Add regular, bold and italic faces separately, or enter the weight range for a variable font. Font sizes and layout stay in the website's design code. Pages load only the fonts your theme uses. While a font loads, text appears in a similar system font sized to match, so the page doesn't jump when it arrives. Font files uploaded before this feature get those measurements the next time you save them.
- **Site Settings**: logos, browser icon, company details, address, language and organisation type (used by search engines), announcement bar, analytics and cookie notice, search engine verification codes, and the page-not-found message. The main logo appears at the top of every page and links to the home page; without one, the company name shows there. The logo for dark backgrounds is only shown where your website's design uses it.
  - **Cookie notice.** Cookie-free analytics (Vercel, Plausible, Fathom, Umami) need no banner. With Google Analytics, visitors see your message with **Accept all**, **Reject all** and **Choose** (a switch for each kind of cookie your site uses; necessary ones are always on). Both answers look the same, nothing that sets cookies runs until the visitor answers, and **Cookie settings** in the footer lets them change their mind. Changing the message doesn't ask visitors again; adding a service that needs consent does. The banner also shows in Preview, so you can check its wording.
  - **Scripts** (administrators only). For a chat, booking or analytics widget, first add its address under **Allowed hosts** (for example `https://widget.example.com`), then add the script: its full address, what kind it is, and optionally the pages it belongs on. Analytics and Marketing scripts wait for each visitor's permission, and adding one asks returning visitors again. Choose **Necessary** only for something the site cannot work without that doesn't track people. Scripts run on Preview too, so check them there before publishing. AI can't add or change scripts.

The media library accepts PNG, WebP, JPEG and AVIF (not SVG). Images up to 4 MB upload as they are. Bigger ones, such as phone photos, are shrunk in your browser before uploading (at most 4096 pixels across, which is still more than the site ever shows); the message says by how much. JPEGs stay JPEG and other formats become WebP. The full-size original of a shrunk image isn't kept, so keep your own copy. Transparent PNG or WebP suits logos; use a square PNG for the icon. Give every meaningful image a description (alt text), or mark it decorative. **Description source** says where a description came from. Descriptions written by AI (the automatic suggestion or your AI connection) show **Written by AI: check it** and a note on the image. Check it describes the image accurately, then choose **Confirm description** and Save, or edit it yourself.

In **Media**, search finds images by their description and caption as well as the file name. The list shows each image's description and where it came from; **Needs a description** and **Written by AI: check it** above the list show just those images, with how many there are.

To keep the important part of a picture in view, open the image in **Media**, click it on the subject (the **focal point**) and Save. Where one section needs a different crop, use **Focal point here** under the image in the composer: click the part to keep in view (or use the arrow keys); **Use the one set in Media** goes back. **Image on phones (optional)** shows a different picture on phones, for example an upright version of a wide photo. It needs a description too, unless the use is decorative. Wherever your design crops that image to a fixed shape, and in the composer's thumbnails, the crop centres on that point. The picture shown when someone shares a page (on social media or in a chat) is cropped to 1200 × 630 around the same point. Images smaller than 1200 × 630 in both directions, and images uploaded before Design OS 1.0, share the whole picture instead. To give an older image the crop, open it in Media, choose **Edit Image**, move the focal point, choose **Apply Changes**, then **Save**. Images also show a soft blurred version of themselves while they load; older images get it the next time they are saved.

**Replace image:** open the image in Media and choose **Choose a new image…** under _Replace image_. Changes you haven't saved on that screen (description, caption, focal point) are saved first; if they can't be, nothing is replaced until you fix what's highlighted. Every page, case study and setting that uses it shows the new image from your next **Save to Preview**; there is nothing to reconnect. Previews and Live versions you have already saved keep showing the old image until then, so the live site never changes by surprise. The new file gets its own name, and the old file is kept for as long as a saved release uses it.

**Images in the composer:** select a section and choose **Choose image** (or **Change image**). The whole library opens, newest first, with thumbnails. Search by description or file name, pick a folder, or choose **Show more images** to go further back. **Upload new image** adds a file and uses it straight away (into the folder you picked); give it a description in Media when you can.

**The bar at the top:** **← Page settings** goes back to the page's other settings. Beside the title you'll see whether the page is in Preview and on Live, and what's happening (saving, saved, unsaved changes). On the right: show or hide the sections panel and the settings panel, **Undo** and **Redo** (also Ctrl/⌘ + Z and Ctrl/⌘ + Shift + Z), **Preview page** and **Save** (Ctrl/⌘ + S).

**Preview page** saves any unsaved changes, then opens this page as visitors will see it, in its own tab (clicking again refreshes that tab). It shows your saved draft before it's in Preview, in the language you're editing. Saved edits reach the shared Preview, then Live, from the bar at the top of the admin. On a phone, switch panels from the bar at the bottom.

**Light or dark:** the composer follows the admin's theme. Change it from your account page in the admin (**Theme**: Automatic, Light or Dark); Automatic follows your computer's setting. The page preview always shows the website's own colours.

**When a save is refused:** the message names the section and the setting, such as “Not saved. Video section “Our showreel” › Video link or ID: Enter the video ID only.” Fix that setting and save again. If there are more problems, the message says how many.

**Adding sections:** the **Blocks** panel lists every section with a small outline of its shape and a line on what it's for. Drag one onto the page.

**Settings that apply:** a section only shows the settings that matter for its choices. For example, the list of posts to tick appears when **Which posts** is **Choose posts**, and **Order** appears only when the section picks for you. Hidden settings keep their values.

**Videos and dates:** paste a YouTube or Vimeo address into a Video section's **Video link or ID**. When you leave the field it keeps just the video's ID and sets **Video service** to match. Dates such as **Upload date** use a date picker; **Clear** removes one. Visitors see the **Poster image** (or a plain panel with the video's title) and a play button. The player loads only when they press it, so the page stays fast and nothing is sent to YouTube or Vimeo until then.

**Formatting text:** text boxes have a toolbar: **B** (bold), _I_ (italic), **Link** (opens the link picker for the selected words), **H** (subheading), bulleted and numbered lists, and quote. Select words or lines first, then press a button; press it again to undo that formatting. Ctrl+B, Ctrl+I and Ctrl+K (⌘ on a Mac) work too. The text is saved as simple Markdown (`**bold**`, `*italic*`, `[words](/page)`, `- item`), so it reads the same everywhere it's used. Stars and underscores only format when they sit right against words, so `2 * 3` and `file_name` stay as typed. Leave a blank line between paragraphs.

**Editing headings on the page:** click a section's heading on the page itself and type. The heading in the settings panel changes with it. Locked sections can't be edited this way.

**Links in the composer:** type a destination (/about, https://…, mailto: or tel:), or choose **Choose…** to pick one. Search pages, services, case studies and blog posts by title. Choosing a page with named sections lets you link to the whole page or straight to one of its sections. Sections on the page you're editing are listed first. A destination that isn't safe is flagged as you type.

**Linking to a section:** give a section an **Anchor name** (at the bottom of its settings), such as `our-team`. Links to `#our-team` on the same page, or `/about#our-team` from elsewhere, go straight to it. Each name can be used once per page; the page checks flag repeats and links to names no section has.

**Folders:** open Media and choose **Browse by folder** to create folders (and folders inside folders), then drag images into them, or pick a folder on the image's edit screen. Folders only organise the library: an image's address and every place it is used stay the same, and deleting a folder moves its images back to the top level rather than deleting them. Content bundles carry folders with them.

**Deleting images:** select any number in the Media list and choose **Delete**, or delete one from its edit screen. Images used by a saved Preview or Live version can be deleted too: that version keeps showing them until you next **Save to Preview**, and their files are kept for as long as a saved version uses them. Pages in your workspace that used a deleted image show no image there, so pick a new one before saving the next Preview. AI contributors can't delete. Two kinds of image can't be deleted until they're unlocked: those in a locked brand field (logo, icon or sharing image; unlock that field in Site Settings), and those shown by locked content, such as an image in a locked section (unlock it, or choose another image there).

A release keeps the image and font details it was saved with; later changes apply to the next release. Only files used by your published site are publicly accessible.

**Previous / Next:** every edit screen has **‹ Previous** and **Next ›** buttons, with the record's place (for example _3 of 24_), so you can work through a list without going back to it. They follow the list you came from, including its search, filters and sort. Unsaved changes still ask before you leave.

## Approvals and locks

Open **Approvals & locks** at the bottom of a saved record or settings form (save the form first).

| State            | Meaning                                                           |
| ---------------- | ----------------------------------------------------------------- |
| Editable default | A starting point AI may adapt within your brief.                  |
| Approved         | A person approved the choice; it remains editable.                |
| Locked           | Read-only for everyone, people and AI, until a person unlocks it. |

For example, lock **Background** to keep it white while leaving Accent editable. Your edits are recorded as approved, with who approved them and when; a value that happens to match a default is not treated as approved.

- **Beside each field** a badge shows **Approved** or **Locked**. Point at it to see who and when; select it to open Approvals & locks. A locked field is read-only, and the form updates as soon as you change a lock, with no reload.
- **Lock all**, **Approve all** and **Unlock all** change every field of the record at once.
- **Who can unlock:** anyone who can publish can approve and lock. By default they can also unlock. An administrator can choose **Site Settings → Locks → Administrators only**. Then others see **Ask to unlock**, which records the request for administrators in the audit log.
- **When a change is refused** because of a lock, the message names the field and who locked it.
- **Images and fonts:** only their descriptive fields (such as alt text) can be approved or locked, not the file's own details (name, size, dimensions).
- **One section at a time:** in the page composer, select a section and choose **Lock this section**. A locked section shows **🔒 Locked**, and its settings are read-only for everyone, people and AI. It can't be removed, though you can still move it and change the sections around it. Locking Columns (or any section that holds others) locks every section inside it. Unlock it in the composer, or under **Locked sections** in the page's Approvals & locks. Save the composer first: locks apply to the saved page.
- **Locked content** (in the menu) lists everything locked on the site: each field and section, who locked it and when, and any unlock requests still waiting.

**AI contributor** accounts can read approvals and edit unlocked content. They can't unlock, approve, verify facts, delete, publish, read enquiries, or change where visitors' data goes (form delivery, analytics, verification codes). If AI needs a locked value changed, it will ask you to unlock it; lock it again after review.

## Search and visibility

- **Overview → Site health** checks the whole site: missing search details, broken internal links, pages nothing links to, duplicate titles, images without descriptions, figures without evidence and missing company details. **Go to field** opens the record at the field to change; for sections, **Open in the composer**. **Pages by score** lists every page, worst first, with its scores.
- Each page's **Search & quality** tab has **Check this page** and shows its structured data. The check scores the page out of 100 overall and for three things:
  - **Search (SEO):** titles, descriptions, headings, links and images.
  - **Answers (AEO):** questions answered plainly enough for search and AI assistants to quote.
  - **Trust (GEO):** claims backed by approved facts, in your own words.

  A must-fix costs 25 points, a should-fix 10 and a suggestion 4. Each finding has **Go to field**, which opens the tab and the field to change. As you type a **Search title** or **Search description**, it counts the characters and says whether the length is good: aim for 30–60 for a title and 120–160 for a description. **Search result preview** shows roughly how the page will look in results, using the page title, company name and summary wherever you leave a field empty.

- **Search Strategy** describes your business, your clients, what the site should do, and your voice and the claims never to make. Each field says what to write. People and your AI use it to plan pages; none of it appears on the site. It also has three crawler choices: search engines (Google, Bing), AI answer engines that read and cite your pages (ChatGPT search, Perplexity, Claude and others), and AI model-training crawlers (off by default). These choices take effect with your next published release.
- **Check this page** and **Site health** use what you write there:
  - **Claims never to make:** a page that uses one gets a warning.
  - **Words to use:** "clients, not customers" (or "team (not staff)") flags the word to avoid.
  - **Questions clients ask:** Site health lists those no page answers.
  - **Questions this page answers:** a question the page doesn't answer is flagged. So is one it answers only in passing, because a **Key answer** or **Questions and answers** section is easier for search engines and AI assistants to quote.
  - **What should this page help the visitor do?:** once filled in, the check expects a call to action, form, contact section or a button in the opening section (such as a Hero).
- **Tell search engines who you are.** In **Site Settings**, these help search engines and AI answer engines recognise your organisation:
  - **Address for search engines**: the address in parts, with a two-letter country code.
  - **Local business details** (shown when the organisation type is a local business): a map position and opening hours.
  - **About the organisation**: founders (from Team), areas of expertise, areas served, and other profiles such as Wikidata or a company register.

  The home page names everyone in Team, except demo people, and your published services as expertise. A service's **Search & quality** tab adds what kind of service it is and where it's offered (the organisation's areas otherwise). Every team member, post author and founder links to their own team page, in every language.

- **Answer first.** People and answer engines both look for the direct answer.
  - **Key answer:** ask the question as its heading and answer it in about 40–60 words, then add the detail below. The page check asks for a shorter answer when one runs long. With **Include in the page's FAQ structured data** on, the question and answer are described for search engines alongside any **Questions and answers** section. That helps them understand the page; it doesn't guarantee a special search result.
  - **Summary:** lists the main points ("In short").
  - **Comparison table:** compares options in a real table. Add one value per option in each row, and a caption that says what the table compares.
- **Show visitors the content is current.** Posts, services and case studies show **Last updated** at the end; a post shows it only once it has changed after the day it was published. On a page, turn on **Show "Last updated" on the page** (Relationships tab) where freshness matters, such as prices or policies. When someone who can sign off has checked a page or record, they set **Reviewed on** and **Reviewed by** (a person from Team) beside **A person has checked factual claims**. Visitors then see "Reviewed by _name_ on _date_", linked to that person's page, and search engines are told too. Your AI can never set a review. After a post, each author's short bio from Team appears under **About the author**.
- The site publishes a sitemap (with each page's images), `/llms.txt` (a plain map of the site for AI assistants) and `/llms-full.txt` (your services in full, the questions your pages answer, and the verified facts you allow to be cited), in each language you publish (`/fr/llms.txt`), structured data from your visible content, and a generated sharing image for pages without their own. Site search is at `/search`. It searches the titles, summaries and text of pages, posts, services and case studies in the visitor's language, and shows the words around each match. It finds other forms of a word ("studies" finds "study"), the start of a longer word ("photo" finds "photography") and small typos ("acessibility"). Every word typed must match. Password-protected and hidden-from-search-engines pages never appear. Search follows the release: a change shows in search once it's in Preview or Live. Previews are never indexed.

Verified facts belong in **Approved Facts & Evidence**. Warnings are advisory; publication blockers must be fixed.

**Citing your facts on the website.** A fact stays private unless you choose otherwise. To let visitors and answer engines see it, open the fact and:

1. Fill in its **Public source**: the title of the report, article or page, and its publisher, date and web address if it has them.
2. Tick **Can be cited on the website**. Only a person can tick it, never your AI.
3. Add a **Citation** section to quote the fact with its source, or a **Sources** section to list sources at the end of a page.

Only verified facts with the box ticked appear, and only their statement and public source. Your source notes and internal notes never leave the admin. Search engines are told which works the page cites. If a fact goes back to **Pending**, it disappears from the website at your next Publish.

Your sign-offs follow the content. If your AI changes an Approved Fact's statement, source or subject, the fact goes back to **Pending** until you verify it again. If it changes a page or record you had marked **A person has checked factual claims**, that box clears and the record is marked as including AI-assisted claims, so Site health asks for your review. A review (**Reviewed on** and **Reviewed by**) clears the same way. Your own edits keep your sign-offs.

A lock also covers what the locked content shows. If a locked page shows an image, a reusable block, a form, a team member, a service, a project, a client or a fact, your AI cannot change that record and nobody can delete it until the page is unlocked. You can still edit it yourself: its record says **Shown by locked content** and links to each page that uses it, because your change appears there too. Pages and posts that locked content only links to are not frozen.

## History

**Versions** on each record restore earlier content into your workspace without changing Live. Your current approvals and locks always stay: a restore that would change a locked field is refused until you unlock it. Scheduled document changes from older versions affect the workspace only; to publish the whole site at a set time, use **Publish later**.

## Team and sign-in

Administrators invite people from **Overview → Invite a teammate** (or **Users**), choosing a role:

- **Editor**: edits and publishes content, menus, forms, the theme and most of Site Settings; approves, locks and deletes; reads and answers enquiries.
- **Contributor**: edits and saves in the workspace, including new pages. Can't approve, sign off claims, lock, unlock, delete, publish, read enquiries or change where visitors' data goes. Their changes go back to **Editable default** until an editor approves them, and a contributor's change to checked content clears **A person has checked factual claims**.
- **Reviewer**: reads everything except enquiries, approves fields (**Approvals & locks**), ticks **A person has checked factual claims** and verifies facts. Everything else is read-only for them, and they can't lock, publish or use the composer; they check pages in Preview.
- **Administrator**: everything an editor does. Only administrators manage people and AI access, read the audit log, and choose how long enquiries are kept, who can unlock content and where form submissions are sent (webhooks).

The invitation email comes in your site's name and colours. Its link to set a password works once, for 7 days. If email isn't set up, the dialog shows that link for you to send yourself. With **Sign in with Google** set up, invited people can just use their Google account. If password sign-in is off for their role, the email invites them to sign in with Google instead. See [docs/DEPLOY.md](docs/DEPLOY.md#4-optional-sign-in-with-google).

An AI connection works for 90 days at a time. From 14 days before it stops, **Overview → AI editing** asks an administrator to **Renew for 90 days** (one click; administrators are emailed too). If nobody uses it any more, let it expire.

When someone becomes an administrator or an AI tool is connected, every administrator is emailed and Overview shows it for 14 days under **Check these changes were expected**. If one was not expected, remove that access and check the audit log.

Your account screen lists where you are signed in. Sign out any session you do not recognise (or **Sign out everywhere else**), then change your password. Administrators can do the same on anyone's account, for example after a lost laptop.

Administrators can see who did what in **Audit log**: sign-ins, publishing, approvals and locks, account changes, imports and deletions over the last 12 months. Nobody can change or delete its entries.

To change an email address or password, you need to have signed in within the last 15 minutes. If you were signed in earlier, sign out, sign in again, then make the change. This stops someone using a computer you left signed in from taking over your account.

## Building with AI

Expand **Build your website with AI** on Overview for instructions to paste into Claude Code or another AI tool. For a separate company, see [docs/DEPLOY.md](docs/DEPLOY.md): each website gets its own repository, database, uploads and credentials.
