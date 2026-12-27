# Admin Panel — UI/UX Rules

This is the consistency document for the admin panel. Every admin screen follows it. If a screen needs
something this file does not cover, add the rule here first, then build it.

## 1. Relationship to the public site design

- The admin panel uses the **same design tokens, fonts and base components** as the public site. They come
  from `packages/ui` and are defined in
  [../frontend/ui-ux-design-system.md](../frontend/ui-ux-design-system.md). Do not define new colours, fonts
  or radii in the admin app.
- The **feel is different on purpose.** The public site is playful and visual. The admin panel is calm,
  dense and data-first. No striped tiles, no rotated logos, no decorative shapes.
- The admin panel has **no prototype of its own.** This file defines its layout patterns.

| Aspect | Public site | Admin panel |
|---|---|---|
| Goal | Make people want to play | Make work fast and safe |
| Density | Airy, large tiles | Compact rows, more on screen |
| Colour | Bold accents everywhere | Mostly neutral surfaces; colour only carries meaning (status, danger, primary action) |
| Motion | Light hover effects | Almost none; only feedback (spinners, progress) |
| Corner radius | Large | The smaller radius steps from the same scale |

## 2. Layout shell

Every signed-in screen sits inside the same shell.

```text
┌──────────────┬───────────────────────────────────────────────────────────┐
│  Sidebar     │  Top bar: [menu] Breadcrumbs            [status] [theme] [user] │
│              ├───────────────────────────────────────────────────────────┤
│  Zappyo      │  Page header:  Title            [secondary] [Primary action]   │
│  Admin       │                short description                               │
│              │  ─────────────────────────────────────────────────────────── │
│  Dashboard   │                                                                │
│  CATALOGUE   │  Page content (max width 1280px for tables, 880px for forms)   │
│   Games      │                                                                │
│   …          │                                                                │
└──────────────┴───────────────────────────────────────────────────────────┘
```

### Sidebar

- Width 248 px open, 64 px collapsed (icons only, labels as tooltips). The choice is remembered per browser
  (`zappyo:admin-sidebar:v1`) and applied before first paint; without a choice the screen width decides
  (section 14). Below 1024 px the sidebar is an overlay opened from the top bar menu button.
- Items are grouped. Group titles are small uppercase labels. Groups and items come from `lib/navigation.ts`. Each item also has a one-line description, used by its shortcut card on the dashboard.
- An item is shown only if the user has its permission. A group with no visible items is hidden.
- The current item is highlighted with the surface-2 background, a bold label and an accent-coloured icon.
- **Collapsed:** each item is a 40 px square with an 18 px icon, in the middle of the column; a thin line stands
  in for each group title. The column scrolls without showing a scrollbar, which would push the squares aside.
- Items with waiting work show a small count badge. Built in P6-AD-08 for Submissions, Contact messages and Game reports (`components/inbox-counts/`): the
  number after the label in a small pill, "99+" past 99, nothing at zero or for a list the admin may not
  open; screen readers hear "Contact messages (3 waiting)". The counts come from
  `GET /v1/admin/inbox-counts`, read when the panel opens, every 60 seconds and on each page change, and
  equal what each list shows by default. With the sidebar collapsed the count is in the tooltip's name.

| Group | Items |
|---|---|
| (top) | Dashboard |
| Catalogue | Games, Categories, Tags, Collections, Media |
| Submissions | Submissions, Developers |
| Website | Homepage, Navigation, Pages, Blog posts, Blog categories, Blog tags, Blog authors, FAQs |
| SEO | SEO settings, Redirects, Robots and sitemap, Missing metadata, Broken links |
| Advertising | Ads overview, Ad providers, Placements, Ad units, Campaigns, Ad rules, ads.txt, Consent, Ad reports |
| Insights | Analytics |
| Inbox | Contact messages, Game reports |
| System | Admin users, Roles, Settings, Feature flags, Jobs, Storage, Audit log |

The table is the sidebar as built (`NAVIGATION` in `lib/navigation.ts`, checked 2026-12-17), in its order.

### Top bar

- Height 56 px, sticky.
- Left: sidebar toggle, then breadcrumbs (`Games / Car Racing / Builds`). The last crumb is plain text.
- Right: system status chips when relevant (**Ads off**, **Test mode**, **Maintenance mode** — each is a
  coloured chip, shown to every admin, that links to the setting for an admin who may open it), theme toggle, user menu (name, email, roles, My account, Sign out). The user menu's button is a soft
  button, as high (40 px) and as round as the theme toggle beside it.

### Page header

- One `h1` per page. Under it, one optional line of help text.
- **At most one primary action**, on the right ("New game", "Save"). Secondary actions are outline buttons or
  sit in a "More" menu.
- The rule is per screen, not per section: a screen made of sections that each have their own button keeps
  one filled (`accent`) button, and the others are `soft` (P8-AD-08). On **My account** the name's Save is
  the primary, Change password and Turn on two-factor are soft; the internal notes' **Add note** is soft, so
  the submission review keeps Convert to draft game as its primary. An empty state's action may repeat the
  header's primary (section 7).
- For an item being edited, the header also shows its status badge and a "View on site" link when published.

## 3. Density and spacing

Use the spacing scale from the design system. These are the admin defaults:

| Thing | Value |
|---|---|
| Base text size | 14 px (body), 13 px (table cells and hints), 12 px (uppercase labels): the shared classes `text-body-sm`, `text-meta`, `text-meta-sm` (Tailwind's default sizes are removed by `@zappyo/ui/theme.css`) |
| Page padding | 24 px desktop, 16 px mobile |
| Gap between sections | 24 px |
| Card padding | 20 px |
| Table row height | 48 px (56 px when the row has a thumbnail) |
| Form field height | 36 px |
| Gap between fields | 16 px |
| Button height | 36 px (default), 32 px (inside tables) |
| Minimum touch target on mobile | 40 px |

## 4. Tables

- Built with the shared `DataTable`. See [conventions.md](./conventions.md) for behaviour.
- **Toolbar above the table:** search on the left, filters next to it, view options on the right.
  Active filters show as removable chips with a "Clear all" link.
- A filter can have a value when the URL has none (the inboxes open on the **open** items): the filter's
  `unsetLabel` ("Status: open") names it, and its options include one for every value ("All statuses",
  `?status=ALL`), so the list never hides that a filter is on (P6-AD-06).
- **Header row** is sticky. Sortable headers show an arrow; the sorted one is highlighted.
- **Cells:** text left-aligned, numbers right-aligned with tabular digits, dates in one short format
  ("4 Dec 2026, 10:15"), with the exact time in a tooltip.
- **First column** is the identity of the row (icon + title). It is a link to the editor.
- **Last column** is the row action menu (three dots). Its menu lists actions in a fixed order: open, the
  feature's actions, then destructive actions in red at the bottom after a divider. Its button ends 16 px
  from the table's right edge, as far as the checkbox starts from the left edge.
- **Selection:** a checkbox column when bulk actions exist. A bulk bar slides in above the table: "3
  selected · Publish · Hide · Delete".
- **Pagination** at the bottom: "1–24 of 312", page size select (24, 48, 96), previous and next.
- Long text is cut with an ellipsis and shown in full in a tooltip. Tables never scroll sideways on desktop;
  on narrow screens the less important columns hide first. A table with many columns hides them by its own
  width (`hideBelow: 'table-<px>'`), as its room also depends on the sidebar. Games: Developer shows from
  1504 px, Active build from 1344, Created from 1232, Newest build from 1136, Type from 992, Updated from 864.

## 5. Forms

- Forms are a single column, max width 880 px. Two fields may sit side by side only when they are short and
  related (first name / last name, start date / end date).
- **Sections:** a form is split into cards. Each card has a title and one line saying what it is for.
- **Dropdowns, checkboxes and radio buttons** are `Select`, `Checkbox` and `Radio` of `@zappyo/ui`, never raw
  ones ([FE-0038](../frontend/decisions/FE-0038-themed-select-checkbox-and-radio.md)).
- **Labels** sit above fields. Required fields are marked with "(required)" text, not only a colour or star.
- **Hints** sit under the field in muted text. **Errors** replace the hint, in the danger colour, with an icon.
- **Action bar:** sticky at the bottom of the form: unsaved-changes text on the left, Cancel and Save on the
  right. Save is the only primary button.
- **Character counters** on fields with a recommended length (meta title, meta description).
- **The game editor uses tabs** because it is large:

  `Basic` · `Media` · `Game configuration` · `Content` · `SEO` · `Publication` · `Builds` · `Advertising` ·
  `Analytics` (shown only with `analytics.view`)

  - Each tab is its own route and saves on its own.
  - A tab with errors or missing required data shows a small warning dot.
  - A tab is only shown from the phase that builds it. No empty tabs.
  - **As built (P2-AD-11):** tabs are links in a "Game sections" navigation, the open one marked
    `aria-current="page"` and underlined in the accent; the warning dot is drawn only, and the link's name
    adds "(missing required information)". A tab is shown from the step that builds it; Game configuration
    and Builds are plain summaries until their steps, because a new game opens on one of them. The header
    has the title, `/games/<slug>`, the status badge, "Disabled" in the danger colour, and View on site
    (a new tab) while the game is published. Read only shows one line under the header saying why.
  - **As built (P2-AD-12):** Basic is the first tab, so `/games/<id>` opens it. Its sections are Title
    and address, Descriptions, Categories and tags, Developer and release, and Licensing. Categories are
    a list of paths ("Racing / Karts") with a "Primary category" radio and Remove on each, and an "Add a
    category" select; tags are chips with Remove and a "Find a tag to add" search whose matches are
    buttons. Read only, the fields show their values with no Save bar, no Remove and no adding.
- Rich text fields use the shared TipTap editor with a fixed, small toolbar (headings 2–4, bold, italic,
  bulleted and numbered lists, link, image, table where the content type allows). No raw HTML mode.
  - The toolbar is one tab stop: the arrow keys, Home and End move between its buttons, and toggles say
    whether they are on (`aria-pressed`). In the text, Tab moves between list items and table cells, so
    **Escape** moves from the text to the toolbar (a hidden hint says so); Shift+Tab from there leaves.
  - The link dialog takes a web address, an email link (`mailto:`) or a path on our site (`/games/…`), and
    refuses anything else with a message. It also removes a link. Where the content type offers it (blog
    posts), it also has **Link to a game or category**: **Choose a game…** opens the game picker with
    published games only, and a select lists the visible categories; the choice fills the address with the
    website's path, and with nothing selected the game's or category's name becomes the link's text.
  - The image button opens the media picker (images only); the image keeps the file's alt text and size.
  - Focus returns to the toolbar button when the link dialog or the picker closes.

## 6. Status badges

One component, `StatusBadge`, renders every status. It always shows **text plus colour**, never colour alone.
Labels are in sentence case ("In review").

Tones come from the design system: `neutral`, `info`, `accent`, `success`, `warning`, `danger`, `muted`.

| Kind | Value | Label | Tone |
|---|---|---|---|
| Game | `DRAFT` | Draft | neutral |
| Game | `IN_REVIEW` | In review | info |
| Game | `SCHEDULED` | Scheduled | accent |
| Game | `PUBLISHED` | Published | success |
| Game | `HIDDEN` | Hidden | warning |
| Game | `ARCHIVED` | Archived | muted |
| Build | `UPLOADING` | Uploading | info (with spinner) |
| Build | `QUEUED` | Queued | neutral |
| Build | `SCANNING` | Scanning | info (with spinner) |
| Build | `PROCESSING` | Processing | info (with spinner) |
| Build | `READY` | Ready | success |
| Build | `FAILED` | Failed | danger |
| Build | `REJECTED` | Rejected | danger (solid) |
| Submission | `PENDING_EMAIL_VERIFICATION` | Awaiting email check | neutral |
| Submission | `AWAITING_FILES` | Awaiting files | neutral |
| Submission | `SCANNING` | Scanning | info (with spinner) |
| Submission | `PENDING_REVIEW` | Needs review | warning |
| Submission | `CHANGES_REQUESTED` | Changes requested | accent |
| Submission | `APPROVED` | Approved | success |
| Submission | `REJECTED` | Rejected | danger |
| Submission | `EXPIRED` | Expired | muted |
| Submission | `CONVERTED_TO_DRAFT` | Converted to draft | muted |
| Scan (a submission file, and the queue's worst file, P6-AD-02) | `NO_FILES` | No files | neutral |
| Scan | `PENDING` | Waiting for scan | neutral |
| Scan | `SCANNING` | Scanning | info (with spinner) |
| Scan | `CLEAN` | Clean | success |
| Scan | `UNSAFE` | Unsafe | danger (solid) |
| Scan | `FAILED` | Scan failed | danger |
| Submission preview (a game ZIP's preview build, P6-AD-03) | `NONE` | No preview | neutral |
| Submission preview | `PROCESSING` | Preparing | info (with spinner) |
| Submission preview | `READY` | Ready | success |
| Submission preview | `FAILED` | No preview | warning |
| Inbox (contact message, game report) | `NEW` | New | warning |
| Inbox | `IN_PROGRESS` | In progress | info |
| Inbox | `RESOLVED` | Resolved | success |
| Inbox | `DISMISSED` | Dismissed | muted |
| Priority | `LOW` | Low | muted |
| Priority | `NORMAL` | Normal | neutral |
| Priority | `HIGH` | High | danger |
| Email verification (developers) | `VERIFIED` | Verified | success |
| Email verification | `UNVERIFIED` | Not verified | warning |
| Content | `DRAFT` | Draft | neutral |
| Content | `SCHEDULED` | Scheduled | accent |
| Content | `PUBLISHED` | Published | success |
| Content | `UNPUBLISHED` | Unpublished | warning |
| Admin user | `INVITED` | Invited | info |
| Admin user | `ACTIVE` | Active | success |
| Admin user | `DISABLED` | Disabled | muted |
| Media | `PROCESSING` | Processing | info (with spinner) |
| Media | `READY` | Ready | success |
| Media | `FAILED` | Failed | danger |
| Two-factor | `ON` | On | success |
| Two-factor | `OFF` | Off | neutral |
| Visibility (categories) | `VISIBLE` | Visible | success |
| Visibility (categories) | `HIDDEN` | Hidden | warning |
| Job (P7-AD-09) | `WAITING` | Waiting | neutral |
| Job | `ACTIVE` | Running | info (with spinner) |
| Job | `DELAYED` | Delayed | warning |
| Job | `FAILED` | Failed | danger |
| Job | `COMPLETED` | Completed | success |
| Queue (P7-AD-09, the dashboard's queues; P8-AD-08) | `PAUSED` | Paused | warning |
| Switch (an ad provider, placement or unit, P5-AD-01 to P5-AD-04) | `ON` | On | success |
| Switch | `OFF` | Off | muted |
| Campaign (P5-AD-05) | `SCHEDULED` | Scheduled | accent |
| Campaign | `RUNNING` | Running | success |
| Campaign | `ENDED` | Ended | muted |
| Campaign | `OFF` | Off | neutral |
| Ad provider check (P5-AD-02) | `NOT_CHECKED` | Not checked | neutral |
| Ad provider check | `OK` | Checked | success |
| Ad provider check | `PROBLEM` | Needs attention | danger |

The build that is live also carries an extra **Active** tag (solid accent). It is a tag, not a status.
Other tags are not statuses either and keep their own small look: "Built-in" on a role, "This device" on a
session, "Private preview" on a preview page. The On/Off or Shown/Hidden word next to a switch is the
switch's own label, not a badge.

Look: a 24 px pill on the raised surface (`bg-surf2`), 13 px/600 text in the tone's colour after a small
dot in the same colour (a spinner instead for running work). `solid` fills the pill with the tone and uses
the page colour for the text. `info`, `success` and `warning` are tokens like `danger`
(design system table 3.1), each tested for AA on the page and both surfaces. A value the panel does not
know shows as itself, neutral.

## 7. Empty, loading and error states

| State | Look | Text rule |
|---|---|---|
| Loading | Skeleton with the same shape as the content. No full-page spinners. | — |
| Empty (nothing yet) | Icon, title, one sentence, primary action button if allowed | "No categories yet. Create the first category to group your games." |
| Empty (filters) | Same, with "Clear filters" | "No games match these filters." |
| Error | Icon, plain message, Retry button, request id in small text | "We could not load the games. Try again." |
| No access | Lock icon, plain message, link back to the dashboard | "You do not have access to this page. Ask a Super Admin if you need it." |

## 8. Dialogs and drawers

| Use | Component | Rule |
|---|---|---|
| Confirm an action | Dialog (small) | Title is the question. Body says what happens. Buttons: Cancel + the named action. |
| A short create or edit (tag, redirect, FAQ item) | Dialog (medium) | Up to about five fields. More than that gets its own page. |
| Look at details without leaving the list (audit entry, contact message, job log) | Drawer from the right | Read-mostly. Can have one or two actions at the bottom. |
| Pick something (games, media, a category) | Dialog (large) with search | Shows what is already selected. |

- The right-hand drawer is the `@zappyo/ui` Dialog placed at the right edge, full height, with a visible
  title (first used by the media details, P2-AD-03). The `Drawer` of `@zappyo/ui` is the phone menu from
  the left and is not used for this.
- A drawer that shows one item of a list (the inboxes, P6-AD-06) is named in the URL, `?open={id}`
  (`useOpenItem`), so a link in a staff email, Back and a reload open it again; closing removes `open` and
  keeps the list's filters. An id that does not exist says so inside the drawer.
- The pickers (`components/pickers`, the media picker first) keep their search and filters inside the
  dialog, not in the URL, and give focus back to the field's button on close.
- Only one dialog at a time. No dialog on top of a dialog, except a confirm.
- `Esc` closes. Focus is trapped inside and returns to the opener on close.
- A dialog with unsaved input asks before closing.

## 9. Drag-and-drop ordering

Used for: categories (tree), homepage sections, collection games, navigation items, FAQ items, screenshots.

- Every draggable row has a visible grip handle on the left. Dragging starts from the handle only.
- A clear line shows where the item will land. In trees, indentation shows the new parent.
- **Keyboard alternative is required:** focus the handle, press Space to pick up, arrows to move, Space to
  drop, Esc to cancel. Also offer "Move up / Move down" in the row menu.
- The new order saves automatically after the drop, with a small "Order saved" toast. If saving fails, the
  list snaps back and shows the error.

**As built (P2-AD-01, [AD-0008](./decisions/AD-0008-sortable-list-and-tree-on-dnd-kit-core.md)):**
`SortableList` and `SortableTree` in `components/sortable`. The dragged row stays outlined where it would
land, so it is the landing line. In a tree, each level is indented 24 pixels; dragging sideways by that
much changes the level, an item moves with everything under it, and the tree takes `maxLevels` (three for
categories). The grip's keys: Space or Enter picks up, up and down move, right and left change the level
in a tree, Space drops, Escape or leaving the grip cancels. Each step is announced ("Platform, position 1
of 1 in Shooter."). The row menu gets `moveUp`, `moveDown` and, in a tree, `moveInto` and `moveOut`, each
`null` where the move is not possible. While saving, grips keep their focus but do nothing. A failed save
announces "The order could not be saved" and shows the API's error. The gallery shows both under "Drag and
drop".

**Inside a form (P2-AD-13):** a list that is one field of a form, such as a game's screenshots
(`MediaListFormField`), does not save after the drop. Reordering, adding or removing marks the form changed,
and the form's Save sends the list in its order with the other fields, so one Save and one stale check
cover the whole tab. Read only, the list shows as plain rows with no grips or buttons.

## 10. Charts

- Built with the shared Recharts wrappers in `components/charts`. Do not style charts per screen.
- Line charts for change over time, bar charts for comparing things, a single big number with a small
  change indicator for stat cards. No pie charts with more than five slices; use a bar chart.
- Colours come from the chart palette in the design system. Series are also told apart by a label or
  legend, never by colour alone.
- Every chart has a title, axis labels where the meaning is not obvious, a tooltip on hover and focus, and a
  "View as table" toggle for accessibility. The drawing itself is hidden from screen readers; they read a
  one-line summary (highest and lowest) and the same numbers as a table, always in the page (P7-AD-01).
  Shown with "View as table", the table scrolls inside a named region the keyboard can reach
  (`tabindex="0"`, "<title>, as a table"; P7-AD-11).
- Chart colours are the theme tokens (`--acc`, `--info`, `--acc2`, `--success`, `--warning`, `--danger`,
  in that order), so a chart follows light and dark themes without its own palette.
- Report dates use the one `DateRangePicker`: last 7, 30 or 90 days or custom dates, at most 366 days, kept
  in the URL as `from` and `to`. Visitor numbers are labelled "estimated" (decision 0030).
- Empty data shows "No data for this period", not an empty grid.
- Ad revenue from a provider is always labelled **"Reported by <provider>"**. Our own counts are labelled
  **"Zappyo analytics"**. Never mix them in one number.

## 11. Upload UI

Two upload widgets, both in `components/upload`, on our own upload client (the shared
`@zappyo/upload-client` through `services/upload-client.ts` and, for a folder, `services/folder-upload-client.ts`,
[AD-0009](./decisions/AD-0009-our-own-upload-client-instead-of-uppy.md)).

| Widget | Used for | Shows |
|---|---|---|
| Image upload | Icons, thumbnails, banners, screenshots, featured images | Drop area, preview, required size and format, progress, alt-text field. Built (P2-AD-02): the rules line (formats, largest size from `GET /upload-limits`, required size), a blob preview with a progress bar and Cancel, "Processing the image…" until the worker is done, then the image from the media host with an alt-text field saved on leaving it, Replace and Remove. A refused file or a failure is shown under the widget; an image smaller than the required size is refused once processed and deleted |
| Game build upload | ZIP file or a whole folder | Drop area with two buttons ("Choose ZIP", "Choose folder"), file count and total size, per-upload progress bar, speed and time left, Pause, Resume, Cancel. Built (P2-AD-16): the limits line first; choosing a ZIP or a folder starts the upload; the bar with "percent · sent of total · speed · time left", Pause and Cancel, then Resume when paused or while the connection is down (it carries on by itself when it is back); a refusal or a failure under the area, with Try again and Choose another build after a failure; "… is uploaded. The new build is being checked now." when done. The full behaviour is in [game-management-flow.md](./game-management-flow.md) Step 2a |

- Limits (max size, allowed types) are shown **before** the user picks a file. They come from settings.
- After the upload, the build widget turns into the **processing status** view (see
  [game-management-flow.md](./game-management-flow.md)).
- If the connection drops, the upload pauses and resumes by itself. The user is told, not blocked.
- Leaving the page during an upload asks for confirmation.

## 12. Feedback and toasts

- Toasts appear bottom-right, stack up to three, and leave after 5 seconds. Error toasts stay until closed.
  Success toasts are announced politely; error toasts are announced at once and have "Details" (the
  request id) and Close. A success toast can carry one action, such as **Undo**.
- Toast text is short and past tense: "Game published".
- Anything that takes longer than a moment shows progress where the user is looking, not in a toast.
- Buttons that start work show a spinner and are disabled until the work ends. No double submits.
- After a save, the screen stays where it is. It does not jump to the list.

## 13. Keyboard and accessibility

- Everything works with the keyboard alone. Tab order follows the visual order.
- A visible focus ring on every interactive element, in both themes.
- Skip link "Skip to content" as the first focusable element.
- Focus never lands under the sticky top bar or table header: the page has `scroll-padding-top` (7.5 rem).
- Real elements: `<button>` for actions, `<a>` for navigation, `<table>` for tables, headings in order.
- Every input has a label. Icon-only buttons have an `aria-label`. Errors are linked to their field.
- Status changes that happen without a click (build finished, toast) are announced to screen readers.
- Text contrast meets WCAG AA in both themes.
- `prefers-reduced-motion` turns off non-essential animation.
- Shortcuts: `/` focuses the table search, `Esc` closes dialogs, `Ctrl/Cmd + S` saves the current form.
- A select only chooses; it never acts on its own change. A keyboard user's arrows and typed letters
  change a select's value on the way to the option they want, so a select that added or saved on change
  would act on every option passed (WCAG 3.2.2). A list filter may follow its select (it only changes the
  view); anything that changes data has a button next to the select.

**As built (P8-AD-03):**

- `/` focuses the first table search on the screen, unless focus is in a field, an editor or a dialog
  (`components/data-table/data-table-toolbar.tsx`).
- When a screen changes and the control that had focus went with the old screen (a checklist link, a
  table row, the sign-in form), focus goes to `<main>`, so the next Tab starts at the new screen's
  content; focus still on something (a sidebar or editor tab link) stays. A page loaded in full keeps the
  browser's start, where the first Tab reaches the skip link (`components/layout/focus-after-navigation.tsx`).
- A control that removes or turns off its own button hands focus on, never to the page itself (Firefox
  and WebKit then start the next Tab outside the page): Next on the last page gives it to Previous and
  Previous on the first to Next (`DataTablePagination`); adding or removing a tag gives it to the tag
  search; a status action whose button goes (Publish becomes Unpublish) gives it to the first action left
  (`hooks/use-focus-kept-in.ts`, on the game, page and blog post status actions).
- The ring is the global `:focus-visible` outline. Date and time fields draw it while focus is anywhere
  inside them (on a part or the calendar button of the browser's own control); the rich-text editor's
  frame draws it around toolbar and text while the text has focus.
- A build's status sentence is one live region that stays in the panel from "Waiting to be processed." to
  "This version is ready." (or the failure), so the end is announced without a click; the toasts have a
  polite region and an alert region that are always in the page.
- The game editor's categories: the select chooses, **Add category** adds, and focus goes back to the
  select.
- `prefers-reduced-motion: reduce` turns every CSS transition and animation off (`styles/globals.css`);
  the panel starts no motion from script.

## 14. Responsive behaviour

The admin panel is designed for desktop first, but must be usable on a tablet and workable on a phone
(checking a submission, hiding a broken game).

| Width | Behaviour |
|---|---|
| 1280 px and up | Sidebar open, full tables |
| 1024–1279 px | Sidebar collapsed to icons by default |
| 768–1023 px | Sidebar becomes an overlay opened from the top bar; low-priority table columns hide |
| Under 768 px | The sidebar stays an overlay. Tables turn into stacked cards (title, status, key fields, action menu); forms are one column; the action bar stays sticky |

These widths are the admin Tailwind breakpoints `md` (768), `lg` (1024) and `xl` (1280), set in
`apps/admin/styles/globals.css`.

Game upload and the game preview work on mobile. Under 768 px both say "A desktop is recommended for
this." in a note at the top (`DesktopRecommendedNote` in `components/feedback`, hidden from `md` up by CSS
alone; P8-AD-13): the build upload on the Builds tab and the build preview in the game editor.

## 15. Dark and light theme

- Both themes are supported from Phase 1, using the token sets from the design system.
- Default follows the system setting. The toggle in the top bar remembers the choice per browser.
- Never use a raw colour value in the admin app. Always a token.
- Check every new screen in both themes.

## 16. Do and do not

| Do | Do not |
|---|---|
| Use the shared `DataTable`, form fields, dialogs and badges | Build a one-off table, input or modal for one screen |
| Put one primary action on a page | Show three filled buttons side by side |
| Say exactly what a dangerous action will do | Write "Are you sure?" with OK / Cancel |
| Show status as text plus colour | Use a coloured dot alone |
| Keep the user on the page after saving | Redirect to the list after every save |
| Show limits before the user uploads | Reject a file after a ten-minute upload for a rule we knew |
| Use plain words: "Hide from website" | Use internal words: "Set visibility flag false" |
| Show progress for background work | Leave the user guessing whether something is happening |
| Hide actions the user is not allowed to do | Show buttons that always fail |
| Load heavy editors and charts only where needed | Ship TipTap and Recharts to every screen |
