# Admin Panel — Game Management Flow

The most important journey in the admin panel, step by step, from the admin's point of view. It must work
for a **non-technical** person holding a browser-ready game ZIP.

What happens on the server during processing is described in
[../backend/game-pipeline.md](../backend/game-pipeline.md). This file describes only what the admin sees and
does. Status values come from [../glossary.md](../glossary.md).

> **Status:** built and tested in [Phase 2](./plans/phase-2-game-management.md) (P2-AD-10 to P2-AD-26;
> checked against the code 2026-12-17). The tables are the design; each **Built** note says where the code
> differs from them. Tested by the panel's own specs (`create-game.spec.ts`, `game-build-upload.spec.ts`,
> `game-build-status.spec.ts`, `game-build-history.spec.ts`, `game-build-preview.spec.ts`,
> `game-publication.spec.ts`, `game-bin.spec.ts`) and the admin-driven scenarios 2 to 7, 9 to 15, 21 and 22
> ([testing.md](./testing.md) section 3).

## The journey at a glance

```text
Create game ─► Add the game files ─► Watch processing ─► Preview privately ─► Fill in details
                                                                                    │
   Roll back ◄─ Activate ◄─ Upload new version ◄─ Publish ◄─ Publish checklist ◄────┘
        │
        └─► Hide / Archive / Delete
```

## Step 1 — Create the game

**Screen:** `/games/new` · **Needs:** `games.create`

| The admin does | The UI shows |
|---|---|
| Clicks **New game** on the games list | A short form: title, slug (filled from the title), integration method |
| Picks an integration method | Four choices with one line of help each, under "How the game is added": **ZIP upload**, **Folder upload**, **External URL**, **Custom configuration** |
| Clicks **Create game** | The game is created as `DRAFT`. The editor opens on the **Builds** tab (or the **Game configuration** tab for an external URL) |

Failure cases:

| Case | What the UI shows |
|---|---|
| Slug already used | Error on the slug field: "Another game already uses this slug." and a free one to try: `Try "<slug>-2".` |
| Title missing | Error on the field. The button stays enabled so the error can be seen on submit. |

**Built (P2-AD-10).** As the tables say; the toast after creating is "Game created".

## Step 2 — Add the game files

**Screen:** `/games/[gameId]/builds` · **Needs:** `builds.upload`

### 2a. ZIP upload or folder upload

| The admin does | The UI shows |
|---|---|
| Opens the Builds tab | The upload area with the limits from settings shown up front: maximum ZIP size, maximum extracted size, maximum number of files, and "The ZIP must contain an exported browser game with an HTML entry file." |
| Drops a ZIP, or clicks **Choose ZIP** / **Choose folder** | File name, size and (for a folder) file count. For a folder, the original folder structure is kept. |
| Clicks **Start upload** | A progress bar with percent, speed and time left. **Pause**, **Resume** and **Cancel** buttons. Status badge: `UPLOADING`. |
| Waits | If the connection drops, the upload pauses and continues by itself. A small note says so. |

The file goes straight from the browser to storage in chunks, using signed URLs from the API. It never passes
through the API server ([AD-0005](./decisions/AD-0005-uploads-go-from-browser-to-storage.md)).

Failure cases:

| Case | What the UI shows |
|---|---|
| File is not a ZIP | Refused before upload: "Choose a .zip file, or use 'Choose folder'." |
| File is larger than the limit | Refused before upload, with the limit and a link to the setting for those who may change it. |
| Admin leaves the page mid-upload | A confirm dialog: "Upload in progress. Leave anyway?" |
| Upload cannot finish after retries | "The upload stopped. Check your connection and press Resume." The uploaded parts are kept. |
| Admin presses Cancel | Confirm, then the upload session is cancelled and temporary files are cleaned up. |

**Built (P2-AD-16).** What the Builds tab does now, where it differs from the tables above:

- The limits line comes first ("A .zip file up to 1 GB, or the game's folder: up to 20,000 files and 2 GB
  in all, each file at most 64 MB."), from `GET /upload-limits`. **Choose ZIP file** and **Choose folder**
  wait until it has loaded; a ZIP can also be dropped on the area.
- The upload **starts as soon as a file or folder is chosen**: there is no separate Start button, so one
  step fewer. A folder is sent without the operating system's leftovers (`.DS_Store`, `Thumbs.db`,
  `desktop.ini`, `._*`, `__MACOSX/`); its paths keep the folder's name, which the worker removes.
- Refused before anything is sent, under the area: a file that is not a `.zip` ("“game.rar” is not a ZIP
  file. Choose a .zip file, or choose the game's folder."), an empty file, a ZIP over `maxArchiveBytes`
  (with the limit), two files dropped at once, and for a folder: empty, too many files, a file over 64 MB
  (with "upload the game as a ZIP file instead"), a file over `maxSingleFileBytes`, or a total over
  `maxExtractedBytes`. The limits are changed on **Settings → Game uploads** (`/system/settings/uploads`,
  P7-AD-07): a refusal over one of those limits (the ZIP's size, the file count, one file's size, the
  total), and the API's own `413 UPLOAD_TOO_LARGE`, is followed by the link "Change the limits in
  Settings → Game uploads" for an admin with `settings.manage` (P8-AD-13). The 64 MB of one folder file is
  not a setting, so it has no link.
- Under 768 px the upload area starts with "A desktop is recommended for this." (P8-AD-13); so does the
  build preview (Step 4).
- While sending: the name, a progress bar, "40% · 4 MB of 10 MB · 2 MB/s · about 3 seconds left" (the
  speed over the last five seconds), **Pause** and **Cancel**. No `UPLOADING` badge: the build exists only
  once the upload completes.
- **Pause** keeps the session; "Paused. What has arrived is kept." **Resume** reads the session and sends
  only what storage does not hold yet (the parts of a ZIP, the files of a folder).
- A part that fails is tried again after 1, 3 and 9 seconds. When every try finds no connection, the upload
  waits: "The connection dropped. The upload carries on by itself when it is back." It carries on when the
  browser says it is online again, or every 10 seconds while it says it is; **Resume** tries at once.
- **Cancel** (while sending, paused or waiting) deletes the session at once, without a confirm, like the
  image upload's Cancel; Pause is the button to use to stop for a while. "Upload cancelled."
- Any other failure (storage refuses a part, the API refuses the session) deletes the session and shows
  the message, with **Try again** (the same file) and **Choose another build**. The API's own messages
  (a path or a limit) are shown as they come.
- Leaving the page while an upload runs, is paused or waits asks first ("Upload in progress. Leave
  anyway?"); leaving the screen in the panel stops it and deletes its session.
- Once complete: "“game.zip” is uploaded. The new build is being checked now." The game is loaded again,
  and another build can be chosen. The status panel then follows the new build (Step 3).
- The upload is offered only with `builds.upload`, for a game not in the bin and not played from an
  external address; otherwise the tab says why.

### 2b. External game URL

**Screen:** `/games/[gameId]/configuration` · **Needs:** `games.edit`

| The admin does | The UI shows |
|---|---|
| Pastes the game URL and clicks **Check URL** | A checklist with a result per line: uses HTTPS, domain is on the allowed list, the page answers, the page allows being embedded |
| All checks pass | "This game can be embedded." The URL is saved. There is no build to process. |

Failure cases:

The API answers every check with a `failure` code (`PUT …/external-source`, kyp/backend/game-pipeline.md
section 12); the UI shows the line for that code. **Check URL** saves the address with its result, so the
checklist and the publish checklist always show what is saved.

| Case (`failure`) | What the UI shows |
|---|---|
| Not HTTPS (`NOT_HTTPS`) | "The address must start with https://". |
| Domain not allowed (`DOMAIN_NOT_ALLOWED`) | "This domain is not on the allowed list." Admins with `settings.manage` also see "Add it to the trusted domains in the Games settings, then check the address again.", whose link opens `/system/settings/games` (P2-AD-26). |
| A private or internal address (`PRIVATE_ADDRESS`) | "This address points to a private network and cannot be used." |
| Too many redirects (`TOO_MANY_REDIRECTS`) | "This address redirects too many times." |
| Not found or an error page (`BAD_STATUS`) | The reason from the API ("The page answered 404 instead of 200."). A **Check again** button when the status is `UNREACHABLE` (a server error). |
| Not a web page (`NOT_HTML`) | "This address does not lead to a web page." |
| The site forbids embedding (`EMBEDDING_REFUSED`) | "This site does not allow its games to be embedded. Ask the owner for an embeddable link." We never try to get around it. |
| The page does not answer (`UNREACHABLE`) | "We could not reach this address." A **Check again** button. |
| A published game and a new address that fails (`422 EXTERNAL_URL_INVALID`) | "The game keeps its current address, because the new one failed: …" with the line above. Hide the game first to save an address that does not pass. |

The daily recheck saves a new status for published games. The configuration tab shows the last status, its
reason and when it was checked.

Checking an address is an edit of the game, like a save on any tab: it sends the game's `updatedAt`, and an
address checked from an older version opens the stale-update dialog without asking the remote site.

## Step 3 — Watch processing

**Screen:** the status panel on the Builds tab, and `/games/[gameId]/builds/[buildId]` for detail

After the upload, the build moves through its statuses by itself. The panel refreshes on its own until a
final status is reached. The admin can leave the page; processing continues.

```text
● Uploaded  ─►  ● Queued  ─►  ● Security scan  ─►  ● Processing files  ─►  ● Ready
```

| Status | What the UI shows |
|---|---|
| `QUEUED` | "Waiting to be processed." Position in the queue if known. |
| `SCANNING` | "Checking the files for problems." |
| `PROCESSING` | The current step in plain words: extracting, finding the start file, detecting the game type, storing files. A progress bar when the server reports progress. |
| `READY` | A success card: detected game type, start file, number of files, total size. Buttons: **Preview** and, if it is the first build, a hint to continue with the details. |
| `FAILED` | A red card with the reason in plain words, a **Show log** link and a **Retry** button. |
| `REJECTED` | A solid red card: "This build failed a security check and cannot be used." The reason, the log, and **Upload a different build**. No Retry. |

Failure cases and their messages:

| Case | Status | Message |
|---|---|---|
| The file is not a valid ZIP or is damaged | `FAILED` | "This file is not a valid ZIP archive. Export the game again and upload a new file." |
| No HTML entry file found | `FAILED` | "We could not find the game's start file (for example index.html). If it has another name, set it and try again." Shows the list of HTML files found and a **Set entry point** field. |
| The game sits inside an extra folder in the ZIP | `READY` | Handled automatically. The build page's **Log** says so at the extract stage: `Removed the wrapping folder "MyGame".` |
| Too many files, or too large after extraction | `FAILED` | The limit and the actual number. |
| ZIP bomb, path that escapes the folder, symlink, unsafe file type | `REJECTED` | "The archive contains unsafe content: <reason>." |
| Malware scan found something | `REJECTED` | "The security scan flagged a file: <file name>." |
| The scanner could not run | `FAILED` | "The security scan could not be completed. Try again in a few minutes." Never treated as passed. |
| Processing took too long | `FAILED` | "Processing timed out." **Retry** button. |
| Storage problem | `FAILED` | "We could not store the files. Try again." (Planned: the request id shown for support. Not built; the build's page shows its log instead.) |
| Engine not recognised | `READY` | Detection shows "Unknown — treated as HTML5". The admin can choose the game type by hand on the Game configuration tab. |

Detection is advice, not a verdict. The admin can always choose another engine on the Game configuration
tab. The entry point is chosen while a build is processed: a `FAILED` build without one gets its
**Set entry point** field on the build's page (P2-AD-17); a `READY` build keeps its entry point, and another
start file means uploading a new version.

**Built (P2-AD-17).** What the status panel and the build's page do now, where they differ from the tables
above:

- The Builds tab shows the panel of the newest build (the first of the version history), above the upload.
  It reads the build every two seconds until it is `READY`, `FAILED` or `REJECTED`, then stops; a build
  that ends while the admin watches loads the game again (its publish checklist and warning dots).
- The five steps are a list: those passed say "(done)", the current one is marked, and a failed build is
  "(stopped here)" at the step of the stage it failed in (fetching, the archive check and the malware scan
  are the security scan; the rest is processing files).
- `QUEUED`: "Waiting to be processed." (the API gives no queue position). `SCANNING`: "Checking the files
  for problems: scanning for malware." `PROCESSING`: the stage in words ("Extracting the files.",
  "Finding the start file and the engine.", "Storing the files."). Both show the worker's progress bar.
  A build asked to stop adds "Stopping, as asked."; **Stop processing** asks it (`POST …/cancel`), and it
  ends `FAILED` with `CANCELLED`, which can be retried.
- `READY`: "This version is ready." with the engine (the detected one, the one chosen by hand marked "(chosen
  by hand)", or "Unknown — treated as HTML5"), start file, files and size, and **View the build's
  details**. With `games.preview` and its files kept, **Preview** opens Step 4 (P2-AD-19). **Activate** is
  in the version history's row menu (Step 9, P2-AD-20).
- `FAILED` and `REJECTED`: the advice for the error code (the messages above), then "Reason:" and the
  worker's own message, which names the file or the limit. **Retry** is offered only where trying again can
  help: the scanner, storage, the time limit, an unexpected error, a cancel. Any other failure, and every
  rejected build, offers **Upload a different build** instead, which goes to the upload on the Builds tab.
  **Show log** opens the build's page at its log.
- "No HTML entry file found" puts **Set the start file** in the card itself, on the tab and on the build's
  page: a choice among the HTML files found, then **Set start file and retry** (`PATCH` the entry point,
  then retry). A build with no HTML file at all asks for another upload.
- Without `builds.upload`, or for a game in the bin, the cards offer no action, only the links.
- The build's page `/games/[gameId]/builds/[buildId]` sits inside the game editor with the Builds tab
  marked and the trail `Games / <title> / Builds / Build details`. Under **All builds** and the panel:
  **About this build** (uploaded by, uploaded, processed, files, size, start file, note, files deleted),
  **Detection** (detected engine with how sure, engine chosen by hand, what was seen, the HTML files
  found; "Advice, not a verdict"), **Safety checks** (malware scan, refused files, findings as "Advice"
  or "Blocks the build", unknown file types, system files left out) and the **Log** (time, stage and
  message of each line).

## Step 4 — Preview privately

**Screen:** `/games/[gameId]/builds/[buildId]/preview` · **Needs:** `games.preview`

| The admin does | The UI shows |
|---|---|
| Clicks **Preview** on a `READY` build | The game in a sandboxed frame, loaded from the private preview address on the game domain with a short-lived token. It uses the same game player as the public site. |
| Switches device size | Desktop, tablet, phone portrait, phone landscape frames |
| Plays the game | A side panel with the player events (ready, loading progress, errors, SDK messages) so problems are visible |
| Clicks **Fullscreen**, **Reload** | Same behaviour players will get |

Rules:

- The preview never runs on the admin site's own origin, so the game cannot touch the admin session
  ([AD-0006](./decisions/AD-0006-untrusted-game-preview-on-the-game-domain.md)).
- The preview link stops working when the token expires. The screen asks for a fresh one by itself.
- A **Private preview** tag and a note always say the game is untrusted, has not been checked by people, runs
  locked down on its own address and that its private address changes every 15 minutes (built text, P2-AD-19).
- Under 768 px a note at the top says "A desktop is recommended for this." (P8-AD-13).

Failure cases:

| Case | What the UI shows |
|---|---|
| The game does not finish loading before the timeout | The player's timeout error with **Retry**. (Planned hint "Check the entry point and the loading timeout on the Game configuration tab.": not built.) |
| Assets fail to load (wrong paths, wrong file types) | The failing requests are listed in the event panel. |
| The browser has no WebGL | The player's "not supported on this device" message. |
| The build is not `READY` | The preview is not offered. The button is disabled with the reason. |

**Built (P2-AD-19).** The screen sits under the editor's tabs, with the trail ending in "Preview" and a
**Build details** link back. It shows "Preview of version N", a **Private preview** tag and a note that the
game is untrusted and runs on its own address. It asks the API for the private address
(`POST …/preview-token`) and plays the build in the shared player (`useGamePlayer` with
`GamePlayerStage`, the address as `previewSource`), as the website will play it once live: the game's player
settings (`commonGamePlay`, shared with the API), this build's engine (the one chosen by hand first). A new
draft with no devices chosen yet is previewed as playable on every device.

- **Devices:** Desktop, Tablet (820 px) and Phone (390 px) widths. Phone landscape is left out: the frame
  keeps the game's own shape, so it adds nothing over the phone width.
- **Reload** starts a fresh player; **Fullscreen** where the game allows it. The **Player events** list
  (with **Clear**) shows what the player and the game did.
- **Address renewal:** a new address is asked for one minute before the old one ends (never sooner than
  five seconds apart); a running game keeps its frame and the next Reload or Retry uses the new one. If the
  renewal fails: "The private address could not be renewed. The game keeps running until {time}; reload the
  page to get a new address."
- **Not offered:** a build that is not `READY`, has no start file or whose files were deleted says why, and
  asks for no address. The Preview link appears only where it can work.
- **Loaded in full:** the screen is the only one that may frame the game hosts, and a page's security
  policy belongs to the loaded document, so every link to it is a plain link and the screen reloads itself
  when it was reached inside the app (Back after the trail, for example), showing "Opening the preview…"
  meanwhile ([AD-0011](./decisions/AD-0011-build-preview-loaded-in-full.md)).

## Step 5 — Fill in the details

**Screens:** the editor tabs · **Needs:** `games.edit`

| Tab | What the admin fills in | Phase |
|---|---|---|
| Basic | Title, slug, descriptions, developer name and website, publisher, release date, language, categories (one primary), tags, age classification, licensing | 2 |
| Media | Icon, thumbnail, featured image, banner, screenshots, preview GIF or video | 2 |
| Game configuration | How the game is added, supported devices, the engine (with the active version and its entry point shown), an external game's address, and the player settings: aspect ratio, orientation, fullscreen, keyboard needed, loading timeout, memory, permissions, SDK capabilities, isolation, servers the game may use, start parameters | 2 |
| Content | How to play, controls, features, tips, more about the game, FAQs | 2 (FAQs in 4) |
| SEO | Meta title and description, canonical, social sharing, index switch, search preview | 4 |
| Advertising | Ads on or off for this game, in-game ad settings | 5 |

Each tab saves on its own. A tab with missing required information shows a warning dot. The header always
shows the game's status badge.

**Cross-origin isolation** (Player settings) is only for games that need shared memory, such as some Unity
and Godot builds. Its hint says what it costs: while it is on, the game's page on the website shows no ads
and no other embeds around the game, and a change reaches the game within a minute or two (P8-AD-15;
the website's side is [FE-0035](../frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md)).

### Game images (the Media tab)

Each image says the shape and smallest size it needs, from where the website shows it
(`features/games/lib/game-media.ts`, P2-AD-13). The sizes are advice: a smaller image shows a warning
("smaller than advised: it may look blurred") and still saves. The media library takes the files; the tab
chooses them with the media picker.

| Image | Shape and smallest size | Where the website shows it |
|---|---|---|
| Icon | Square, 512 × 512 | Beside the game's name and on its player. Needed to publish |
| Thumbnail | 4:3, 800 × 600 | Game cards, and behind the player's Play button. Needed to publish |
| Featured image | 16:9, 1,280 × 720 | The home page hero when the game is featured ([prototype-reference.md](../frontend/prototype-reference.md)) |
| Banner | 3:1, 1,920 × 640 | The top of the game page |
| Screenshots | Landscape or portrait as the game plays, 1,280 × 720 either way; up to 20, in order | The game page, in this order |
| Preview | An animated GIF, 4:3, 400 × 300 (video once it is designed) | Plays when a visitor points at the game's card |

The social sharing image is the seventh role. The SEO tab (built, P4-AD-02) sets it; the Media tab keeps it as it
is. One save sends every image at once (`PUT …/media`), with the game's `updatedAt`: images are part of the
game's version, so a save made from an older version opens the stale-update dialog, as on the Basic tab.

### The Game configuration tab

Three parts, each saving on its own (P2-AD-14):

- **Game setup** — how the game is added, its supported devices and, for an uploaded game with an active
  version, its engine (`PATCH /games/{id}`). The engine list starts with "The engine found in the version";
  choosing another also sets it on the active version, so the preview and a later rollback keep it. A
  published or scheduled game keeps how it is added (the choice is disabled with the reason).
- **Game address** — only for an external game: the address with **Check URL** and its checklist
  (section 2b).
- **Player settings** — how the player runs the game (`PUT …/runtime-config`, with its own `updatedAt`).
  Until it is saved once the form shows the defaults and says so; saving them confirms the orientation the
  publish checklist asks for. Servers and start parameters are written one per line, and a wrong line is
  named by its number.

The game setup and the address are both edits of the game, so they share the version the tab loaded: saving
one does not make the other stale.

## Step 6 — The publish checklist

**Screen:** `/games/[gameId]/publication` · **Needs:** `games.view` to see the checklist; each action its own
permission (Step 7)

The Publication tab shows a checklist. Each line is green when satisfied or links to the tab that fixes it.
**Publish stays disabled until every required line is green.** The API checks the same rules again and
answers `422 GAME_NOT_READY` with the missing items if the UI and the server ever disagree.

| Required to publish | Fixed on tab |
|---|---|
| Title and slug | Basic |
| Short description and long description | Basic |
| At least one category, with one marked primary | Basic |
| Licensing information filled in **and** the distribution-rights confirmation ticked | Basic |
| Icon and thumbnail | Media |
| A `READY` build chosen as the active build, **or** a validated external game URL | Builds / Game configuration |
| Supported devices and orientation set | Game configuration |

Recommended, shown as amber hints, not blocking: how to play, controls, at least one screenshot, meta title
and description.

**Built (P2-AD-21).** The lines come from `GET …/publish-check` (`lib/publication.ts`, `checklistLines`); a
missing line says "Missing" and links "Fix on the Media tab" (the tab of `requirementTab`), a met one says
"Done". For an external game the build line reads "A game address that passed the check" and links to Game
configuration. The recommended hints are how to play, controls and a screenshot, each with an "Add on the …
tab" link; the meta title and description join them with the SEO tab (P4-AD-02), for an admin who may read
the game's SEO fields. Publish and Schedule are
disabled with the reason under them ("Complete every required line of the checklist first.") while the
check is loading, failed or not ready.

## Step 7 — Publish

| The admin does | The UI shows |
|---|---|
| Clicks **Publish** | A confirm dialog: "Publish 'Car Racing'? It will be visible to everyone." |
| Confirms | Status becomes `PUBLISHED`. Toast "Game published". A **View on site** link appears in the header. |
| Or clicks **Schedule** | A date and time picker (admin's local time, shown with the time zone). Status becomes `SCHEDULED` with the publish time shown. **Cancel schedule** returns it to `DRAFT`. |
| Or clicks **Send for review** | Status becomes `IN_REVIEW`. Someone with `games.publish` publishes it later. |

Failure cases:

| Case | What the UI shows |
|---|---|
| Something required is missing (`422`) | The checklist refreshes and highlights the missing lines. |
| Another admin published or changed it first (`409`) | "This game was changed by someone else. The page has been refreshed." |
| The game is disabled (`409`, "This game is disabled. Enable it before publishing it.") | The message, and the **Enable** action. |

Which actions the API allows from each status is the table in
[../backend/game-pipeline.md](../backend/game-pipeline.md) section 11, "Status changes". A scheduled game
whose time comes while something required is missing, or while it is disabled, goes back to `DRAFT`; the
audit log says why.

**Built (P2-AD-21).** The tab offers only the actions the status table allows and the admin may take, in
this order: Publish, Schedule, Cancel schedule, Send for review (`games.edit`), Hide, Archive, then Disable
or Enable (`games.publish` for all but Send for review); a game in the bin gets none, and the tab says why
when there is none. A status line says where the game stands ("Scheduled: it will be published on …",
"Published: visible to everyone. First published on …"). **Schedule** asks for the date and time in a
`datetime-local` field with "Your time zone: …" under it, refuses a time that is not in the future before
sending, and on a scheduled game is titled "Change when 'Car Racing' is published?" starting from the
chosen time; the toast says "Publish scheduled for …". Each action answers the whole game, which replaces
the cached one, so the header's status and View on site follow. A `422` closes the dialog, puts the
`details` in the checklist, marks the lines it named and says "Publishing was refused: the game is not
ready. The lines marked below are missing."; a `409` reads the game again and says the sentence above, or
the API's own words when the game was disabled meanwhile (Publish is then off and **Enable** offered). Any
other failure stays in the dialog to try again.

## Step 8 — Upload a new version

**Screen:** Builds tab · **Needs:** `builds.upload`

| The admin does | The UI shows |
|---|---|
| Uploads another ZIP on a published game | A note: "The live version keeps running while this one is processed." The new build goes through Steps 2–4. |
| Previews the new build | Same preview as Step 4. The live game is untouched. |

The version history table lists every build: version number, status, size, who uploaded it, when, and an
**Active** tag on the one that is live.

**Built (P2-AD-18).** The history sits under the upload on the Builds tab, newest first, 24 to a page (the
page is in the address). Each version links to its page and carries its note; a build whose files were
deleted says "Files deleted" in place of its status. While a build on the page is on its way, the page is
read again every five seconds; a finished upload and a build that ends on the status panel refresh it at
once. The upload on a published game says "The live version keeps running while a new one is uploaded
and processed." The row menu has **Open**, and **Preview** for a ready version whose files are kept, with
`games.preview` (P2-AD-19); **Activate** and **Delete** (Steps 9 to 11, P2-AD-20).

## Step 9 — Activate (publish the new version)

**Needs:** `builds.activate`

| The admin does | The UI shows |
|---|---|
| Clicks **Activate** on a `READY` build | Confirm dialog: "Make version 3 the live version of 'Car Racing'? Players will get it on their next load." |
| Confirms | The Active tag moves to that build at once. Toast "Version 3 is now live". |

Only `READY` builds can be activated. The button is hidden for every other status.

**Built (P2-AD-20).** **Activate** is in the version history's row menu, with `builds.activate`, for a
`READY` version whose files are kept and that is not live; a game in the bin offers it nowhere. The confirm
says "Players will get it on their next load. The current version stays in the history." and its button is
**Make live**. On success the Active tag moves on the history at once, the history and the "Active build"
line are read again, and a toast says "Version 3 is now live." Two admins activating at once are not
refused: the API runs one after the other. When the version replaced is not the one the screen showed as
live, the toast adds "It replaced version 4, which another admin had made live in the meantime." A refusal
(`409`) is shown in the dialog.

## Step 10 — Roll back

Rolling back is the same action as activating, on an older build.

| The admin does | The UI shows |
|---|---|
| Clicks **Activate** on an older `READY` build | Confirm dialog worded as a rollback: "Roll back 'Car Racing' to version 2?" |
| Confirms | Version 2 is live again. The newer build stays in the history. |

**Built (P2-AD-20).** A version older than the live one is worded as a rollback: "Roll back 'Car Racing' to
version 2?", "Version 2 becomes the live version again. The newer versions stay in the history.", button
**Roll back**. Scenario 10 checks that the public game resource then plays the older build.

## Step 11 — Clean up old builds

**Needs:** `builds.delete`

- **Delete** is offered only on builds that are not active and not waiting or being processed (cancel those
  first).
- Confirm dialog says the files will be removed and that this cannot be undone.
- The active build can never be deleted. The button is not shown.
- The version stays in the history, marked "Files deleted", without preview, activate or retry.
- Old versions are also removed every night: each game keeps its newest inactive versions (5 by default,
  only versions older than 7 days are removed). Both numbers are in **Settings → Games**.

**Built (P2-AD-20).** **Delete** sits last in the row menu, in the danger colour, with `builds.delete`: "Delete
the files of version 2?" — the files are removed from storage, it can no longer be previewed or made live,
the version stays in the history, "This cannot be undone." (button **Delete files**). A toast says "The files
of version 2 are deleted." and the row says "Files deleted". If the API answers `503` (the build is deleted
but its files are not queued for removal yet) its message stays in the dialog with the button to try
again, and the history is read again. A version whose files are marked deleted keeps Delete, worded "Remove
the files of version 2 again?", for that case.

## Step 12 — Hide, archive, delete

**Screen:** Publication tab or the row menu on the games list

| Action | Needs | Result | Confirm text |
|---|---|---|---|
| **Hide** | `games.publish` | Status `HIDDEN`. The game leaves the public site at once and can be published again. | "Hide 'Car Racing'? It will disappear from the website right away." |
| **Archive** | `games.publish` | Status `ARCHIVED`. Retired, kept for history. It can be published again later. | "Archive 'Car Racing'? It will be removed from the website." |
| **Move to bin** | `games.delete` | Soft delete. The game moves to the bin and can be restored (**Restore** also needs `games.delete`). | "Move 'Car Racing' to the bin?" Toast offers **Undo**. |
| **Delete forever** (from the bin) | `games.delete` | Removes the game and its builds. | Requires typing the game title. "This cannot be undone." |
| **Restore** (from the bin or the editor) | `games.delete` | The game leaves the bin with the status it had. | No confirm needed. |
| **Duplicate** | `games.create` | A new `DRAFT` copy of the details, without builds. | No confirm needed. |

After Hide or Archive, the public page for the game answers "not found", and the sitemap no longer lists it.

**Built (P2-AD-21).** Hide and Archive are on the Publication tab with the texts above (Hide and Archive both add "You can
publish it again later.", Archive is in the danger colour); on the games list they are bulk actions
(P2-AD-09), and the row menu has Open, Duplicate and Move to bin. The emergency switch sits with them: **Disable** ("Disable 'Car
Racing' now?", the danger colour) and **Enable** ("Enable 'Car Racing' again?") each ask for a reason, which
goes to the audit log; the header says "Disabled" beside the status. Scenario 11 checks that the public game
resource answers `404` at once after Hide and Archive.

**Built (P2-AD-22).** The panel says **bin**, not Trash, as its other screens already do. **Move to bin** is in
the games list's row menu and in the Publication tab's last section, **Copy or remove**: "Move 'Car Racing' to
the bin?" — "It leaves the website at once. You can restore it from the bin." (button **Move to bin**). The
toast "'Car Racing' moved to the bin" offers **Undo**, which restores it. The **Bin** (`/games/trash`, linked
from the games list) lists the games in the bin with **Restore** and **Delete forever**: "Delete 'Car Racing'
forever?" — "The game, every version of it and all their files are removed. This cannot be undone.", with the
title typed to confirm. A game still uploading or processing a build is refused with the API's message in the
dialog. A game in the bin opens read only in the editor, and its line has **Restore**. **Duplicate** (row
menu and Publication tab) makes the `DRAFT` copy and opens it ("Copy created: 'Car Racing (copy)'").

## What the admin never has to do

- Edit a configuration file or touch the server.
- Rename files inside the ZIP in the common cases (nested folder, standard engine layouts).
- Understand headers, MIME types or compression. The platform sets those.
- Wait on the upload screen. Processing continues in the background and the result is waiting when they return.
