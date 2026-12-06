# Part 4: Revisions

Everything changed since the first wireframe pass ([`fe636fb`](https://github.com/wyattocai-cpu/clearpath/commit/fe636fb)), grouped by kind. Each row links the commit(s) that made the change.

## Features

| Change | Commit(s) |
| --- | --- |
| Replaced the mock login with real Supabase sign-in, route protection, and each user's live roles and permissions. | [`d7e7c0a`](https://github.com/wyattocai-cpu/clearpath/commit/d7e7c0a) |
| Connected the Queue, Library and app shell to the database, with row-level security deciding who sees what and a live notification bell. | [`8d63673`](https://github.com/wyattocai-cpu/clearpath/commit/8d63673) |
| Made the Review Workspace fully working: checklist results, threaded comments, triage, every stage move, and a CSV audit trail export. | [`cf3cc72`](https://github.com/wyattocai-cpu/clearpath/commit/cf3cc72) |
| Added Jira-style `field:value` search with suggestions to global search, the Library and the Queue. | [`00528cd`](https://github.com/wyattocai-cpu/clearpath/commit/00528cd) |
| Turned finished search terms into removable chips. | [`dc5816d`](https://github.com/wyattocai-cpu/clearpath/commit/dc5816d) |
| Let reviewers check out, compare and restore any version from the Workspace history. | [`a17dbfa`](https://github.com/wyattocai-cpu/clearpath/commit/a17dbfa) |
| Added a Profile page with your roles, your assets and exactly what your permissions allow. | [`fdff444`](https://github.com/wyattocai-cpu/clearpath/commit/fdff444) |
| Made the Permissions matrix save to the database, editable by admins only, with account activation on the Users tab. | [`5008cad`](https://github.com/wyattocai-cpu/clearpath/commit/5008cad) |
| Put Workspace in the sidebar (it reopens your last asset) and added ⌘K to open any asset. | [`3469216`](https://github.com/wyattocai-cpu/clearpath/commit/3469216) |
| Made New Submission upload the file and create the real asset, version, disclosures and checklist. | [`cd4ff00`](https://github.com/wyattocai-cpu/clearpath/commit/cd4ff00) |
| Built a dedicated submitter experience: a Submissions page, a status-first Workspace, and once-a-day nudges to reviewers. | [`b9cdfbb`](https://github.com/wyattocai-cpu/clearpath/commit/b9cdfbb) |
| Required a note when requesting changes and gave submitters a fix-it flow with failing checks up top and a prefilled new version. | [`f66f828`](https://github.com/wyattocai-cpu/clearpath/commit/f66f828) |
| Gave submitters the Library so they can browse and search their past assets. | [`a128396`](https://github.com/wyattocai-cpu/clearpath/commit/a128396) |
| Sent resubmissions straight back to the reviewer who asked for changes, skipping triage, and made them searchable. | [`74545cb`](https://github.com/wyattocai-cpu/clearpath/commit/74545cb) |
| Added optional due dates at submission, a "Due this week" Queue filter, and due tags across the app. | [`e833b39`](https://github.com/wyattocai-cpu/clearpath/commit/e833b39) |
| Added an AI pre-check that reviews new submissions against their checklist, so submitters fix or override flags before human review. | [`29426aa`](https://github.com/wyattocai-cpu/clearpath/commit/29426aa) |
| Added a comment tool for highlighting an area of the asset and commenting on it. | [`306c967`](https://github.com/wyattocai-cpu/clearpath/commit/306c967), [`20d38af`](https://github.com/wyattocai-cpu/clearpath/commit/20d38af) |
| Made the AI check run as soon as the file is picked and fill in the disclosure text it finds. | [`67b8338`](https://github.com/wyattocai-cpu/clearpath/commit/67b8338) |
| Added `*` and `?` wildcards to search. | [`1659f8d`](https://github.com/wyattocai-cpu/clearpath/commit/1659f8d) |
| Removed the last demo data so everything shown is live, including the Library drawer's version history, audit trail and export. | [`51ff155`](https://github.com/wyattocai-cpu/clearpath/commit/51ff155) |
| Added Queue display settings for choosing which details show on table rows and board cards. | [`ad9e19a`](https://github.com/wyattocai-cpu/clearpath/commit/ad9e19a) |
| Added common pitfalls: reviewers propose them, principals approve them, submitters see them as tips and the AI looks for them. | [`1a9ddce`](https://github.com/wyattocai-cpu/clearpath/commit/1a9ddce) |
| Made checklist checks instant, saving in batches in the background. | [`59d20e3`](https://github.com/wyattocai-cpu/clearpath/commit/59d20e3) |
| Added Check all / Uncheck all to the checklist. | [`59d20e3`](https://github.com/wyattocai-cpu/clearpath/commit/59d20e3) |
| Added animations: pages and lists ease in, overlays slide and fade, and controls respond when pressed (all off with reduced motion). | [`4885714`](https://github.com/wyattocai-cpu/clearpath/commit/4885714) |
| Added "Assign to me" for reviewers and highlighted @mentions in comments, with your own mentions stronger. | [`343bfbe`](https://github.com/wyattocai-cpu/clearpath/commit/343bfbe) |
| Added @mention autocomplete in comments and replaced the browser's assignee dropdown with a searchable, branded picker. | [`2474c65`](https://github.com/wyattocai-cpu/clearpath/commit/2474c65) |
| Merged Triage into Submitted: reviewers assign, set risk and due date, and start the review from one column. | [`a5000b6`](https://github.com/wyattocai-cpu/clearpath/commit/a5000b6) |
| Added email notifications for pending actions (submission received, changes requested, assigned, escalated, approval needed, approved), with per-kind settings on Profile. | [`2fa7a31`](https://github.com/wyattocai-cpu/clearpath/commit/2fa7a31), [`99e9702`](https://github.com/wyattocai-cpu/clearpath/commit/99e9702) |
| Added a Playwright end-to-end suite that signs in as every role and checks what each can see and do. | [`9f23b64`](https://github.com/wyattocai-cpu/clearpath/commit/9f23b64) |
| Added branded tooltips everywhere, a help menu (press ?) with a guide for your role, and an "Are you sure?" before final sign-off. | [`6240268`](https://github.com/wyattocai-cpu/clearpath/commit/6240268) |
| Added @mention suggestions to comments drawn on the asset, opening into whichever side has room. | [`85d5f44`](https://github.com/wyattocai-cpu/clearpath/commit/85d5f44) |
| Carried the reviewer's checklist results and notes over to resubmitted versions, tagged "from vN" until re-checked. | [`9044965`](https://github.com/wyattocai-cpu/clearpath/commit/9044965) |
| Enforced separation of duties everywhere: nobody triages, reviews or approves their own submission, in the database and the UI. | [`69b0563`](https://github.com/wyattocai-cpu/clearpath/commit/69b0563) |

## Tweaks (small, but important stuff)

| Change | Commit(s) |
| --- | --- |
| Listed the demo account emails on the login page. | [`a774653`](https://github.com/wyattocai-cpu/clearpath/commit/a774653) |
| Lined up the text in the Queue stat tiles. | [`071a2dd`](https://github.com/wyattocai-cpu/clearpath/commit/071a2dd) |
| Replaced the coloured title tiles with drawn, channel-specific previews of each asset. | [`6e6778f`](https://github.com/wyattocai-cpu/clearpath/commit/6e6778f) |
| Changed the nudge marker from a filled "!" to a small bell with some breathing room. | [`f66f828`](https://github.com/wyattocai-cpu/clearpath/commit/f66f828), [`315f3f1`](https://github.com/wyattocai-cpu/clearpath/commit/315f3f1) |
| Moved the nudge bell into the board card footer so long names can't hide it. | [`2b562e8`](https://github.com/wyattocai-cpu/clearpath/commit/2b562e8) |
| Made board cards roomier, then taller instead of wider so the board never scrolls sideways. | [`e70809e`](https://github.com/wyattocai-cpu/clearpath/commit/e70809e), [`17c3fd0`](https://github.com/wyattocai-cpu/clearpath/commit/17c3fd0) |
| Stopped board columns scrolling on their own so the whole page scrolls instead. | [`8abfe9e`](https://github.com/wyattocai-cpu/clearpath/commit/8abfe9e) |
| Added the Clearpath logo mark to the login page and the app icon. | [`88a147f`](https://github.com/wyattocai-cpu/clearpath/commit/88a147f) |
| Dropped the "stuck" label so stuck tickets just show an amber day count. | [`31cacce`](https://github.com/wyattocai-cpu/clearpath/commit/31cacce) |
| Made the promo dates, summary and disclosures optional on the submission form. | [`67b8338`](https://github.com/wyattocai-cpu/clearpath/commit/67b8338) |
| Collapsed the Workspace's AI notes by default, with expand per item or all at once. | [`67b8338`](https://github.com/wyattocai-cpu/clearpath/commit/67b8338) |
| Made the comment tool button fill while it's on. | [`3d770a1`](https://github.com/wyattocai-cpu/clearpath/commit/3d770a1) |
| Marked required fields with a red star instead of labelling the optional ones. | [`4416ba4`](https://github.com/wyattocai-cpu/clearpath/commit/4416ba4) |
| Turned the Workspace side panel tabs into icons. | [`4b589f4`](https://github.com/wyattocai-cpu/clearpath/commit/4b589f4) |
| Hid the scrollbars on the Workspace side panel and the sidebar. | [`f40c748`](https://github.com/wyattocai-cpu/clearpath/commit/f40c748) |
| Swapped the checklist's text ✓ / ✗ / – for clean line icons in one control. | [`f40c748`](https://github.com/wyattocai-cpu/clearpath/commit/f40c748) |
| Used the same check icon everywhere instead of text checkmarks. | [`ee78f6b`](https://github.com/wyattocai-cpu/clearpath/commit/ee78f6b) |
| Tidied how a recorded pitfall shows on a failed checklist item and moved pitfall management to the Pitfalls page. | [`4c0353f`](https://github.com/wyattocai-cpu/clearpath/commit/4c0353f), [`85457ad`](https://github.com/wyattocai-cpu/clearpath/commit/85457ad) |
| Removed "Blocker" and "Auto-checked" from checklist items, so approval now needs every item answered and none failing. | [`3fe4caa`](https://github.com/wyattocai-cpu/clearpath/commit/3fe4caa) |
| Moved to one typeface (IBM Plex), larger text, border-only cards and one control radius. | [`bab474f`](https://github.com/wyattocai-cpu/clearpath/commit/bab474f) |
| Switched labels and tags to sentence case. | [`43b09c2`](https://github.com/wyattocai-cpu/clearpath/commit/43b09c2) |
| Showed status as plain text with a small marker instead of coloured pills. | [`28020c8`](https://github.com/wyattocai-cpu/clearpath/commit/28020c8) |
| Replaced the stat tiles with a tab strip, flattened the checklist and dropped the drawn thumbnails. | [`6cc3e85`](https://github.com/wyattocai-cpu/clearpath/commit/6cc3e85) |
| Removed duplicate page titles and repeated status, and cut down on middle dots. | [`31421ae`](https://github.com/wyattocai-cpu/clearpath/commit/31421ae) |
| Showed read-only risk in the Workspace as plain text, like everywhere else. | [`32987da`](https://github.com/wyattocai-cpu/clearpath/commit/32987da) |
| Hid actions people can't take: New submission for non-submitters, review actions on your own work, and audit tabs without audit permission. | [`69b0563`](https://github.com/wyattocai-cpu/clearpath/commit/69b0563) |

## Bugs

| Change | Commit(s) |
| --- | --- |
| Fixed the first row of each Library filter group being pushed sideways by its heading. | [`fb6e39a`](https://github.com/wyattocai-cpu/clearpath/commit/fb6e39a) |
| Fixed searching from the Submissions page doing nothing. | [`a128396`](https://github.com/wyattocai-cpu/clearpath/commit/a128396) |
| Fixed the board card product line rendering one letter per line, caused by a shared class name. | [`97d2868`](https://github.com/wyattocai-cpu/clearpath/commit/97d2868) |
| Fixed the New Submission layout squeezing tiles on the Queue and Submissions pages through the same class name. | [`3eb15d9`](https://github.com/wyattocai-cpu/clearpath/commit/3eb15d9) |
| Fixed the misaligned AI notes on Workspace checklist items. | [`67b8338`](https://github.com/wyattocai-cpu/clearpath/commit/67b8338) |
| Fixed "New submission" reopening with the previous form's values. | [`6dbcccc`](https://github.com/wyattocai-cpu/clearpath/commit/6dbcccc) |
| Fixed the notification bell capping the unread count at 12 and the stuck rule drifting from the database's. | [`51ff155`](https://github.com/wyattocai-cpu/clearpath/commit/51ff155) |
| Fixed a stray vertical scrollbar on the Workspace icon tabs. | [`538ef0c`](https://github.com/wyattocai-cpu/clearpath/commit/538ef0c) |
| Fixed checklist results briefly flipping back when two actions followed each other quickly. | [`f7df78c`](https://github.com/wyattocai-cpu/clearpath/commit/f7df78c) |
| Fixed checklist choices only filling in once the pointer left, the fail note form staying open, and ✕ then ✓ clearing the item. | [`9c81eb5`](https://github.com/wyattocai-cpu/clearpath/commit/9c81eb5), [`68e077d`](https://github.com/wyattocai-cpu/clearpath/commit/68e077d) |
| Fixed @mentions only matching an exact, correctly cased name, and matching inside email addresses. | [`2474c65`](https://github.com/wyattocai-cpu/clearpath/commit/2474c65) |
| Stopped emailing the demo accounts' @clearpath.example addresses, which made sends fail. | [`9624811`](https://github.com/wyattocai-cpu/clearpath/commit/9624811) |
| Fixed the mention suggestions staying open after picking a person. | [`85d5f44`](https://github.com/wyattocai-cpu/clearpath/commit/85d5f44) |
| Fixed the Workspace reopening on the old version after a resubmission. | [`9044965`](https://github.com/wyattocai-cpu/clearpath/commit/9044965) |
| Fixed reviewers being offered New submission and the full form (with the AI check) even though they can't submit. | [`69b0563`](https://github.com/wyattocai-cpu/clearpath/commit/69b0563) |
| Stopped review records (sign-off, publish, change request, escalation reason, nudges) being editable outside the action that sets them. | [`69b0563`](https://github.com/wyattocai-cpu/clearpath/commit/69b0563) |
