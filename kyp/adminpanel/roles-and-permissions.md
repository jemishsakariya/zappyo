# Admin Panel — Roles and Permissions in the UI

How the admin panel **uses** permissions. The permission list itself, the role bundles and the enforcement
are owned by the backend: [../backend/auth-and-permissions.md](../backend/auth-and-permissions.md). If this
file and the backend file ever disagree, the backend file wins and this file must be fixed.

> **Status:** built and tested (checked against the code 2026-12-17). The 31 permission keys and eight
> built-in roles are the ones in `packages/validation/src/permissions/permissions.ts` (`PERMISSIONS`,
> `SYSTEM_ROLES`), which the seed writes to the database. Every route, sidebar item, read, write and gated
> control below is checked for every built-in role and a custom single-permission role by
> `apps/admin/tests/role-matrix.spec.ts` (P8-AD-01), from the table in `apps/admin/tests/support/panel-routes.ts`.

## 1. The one rule

**The UI hides what a user cannot do. The API decides what a user can do.**

Hiding is for a clean, honest interface. It is never a security control. Every admin endpoint checks the
permission again on the server.

## 2. How the UI knows the permissions

1. After sign-in, the guarded layout loads the current admin session from the API on the server. The session
   includes the admin's name, roles and the flat list of permissions.
2. The list is given to the app through a `SessionProvider`.
3. Components ask with `useCan('games.publish')` or `<Can permission="…">`. Pages ask with
   `requirePermission('…')`.
4. The code never checks a **role name**. Roles are bundles that admins can edit; permissions are what the
   code checks.
5. If an admin's roles change while they are signed in, the new permissions apply on their next page load,
   or at once when the API refuses one of their actions with `403 FORBIDDEN` (section 6).

## 3. What each permission unlocks

| Permission | Sidebar items | Routes | Buttons and actions |
|---|---|---|---|
| `dashboard.view` | Dashboard | `/` (its numbers, from Phase 2: games by status, builds, and the latest builds with `games.view` too, P2-AD-23; the welcome page itself opens for every signed-in admin, as sign-in lands there) | — |
| `games.view` | Games, Jobs | `/games`, all game editor tabs (read-only), build detail, `/system/jobs` and its Failed uploads view `/system/jobs/failed-uploads` (Retry there needs `builds.upload`) | Open a game, see builds and logs |
| `games.create` | — | `/games/new` | New game, Duplicate (row menu and Publication tab, P2-AD-22), Convert submission to draft (with `submissions.review`) |
| `games.edit` | — | — | Save on Basic, Media, Game configuration and Content tabs; bulk Set category on the games list (P2-AD-25); Send for review (P2-AD-21, the API's rule); the featured switch and Feature / Unfeature in the games list (P3-AD-06, [AD-0012](./decisions/AD-0012-featuring-a-game-is-a-game-edit.md)); SEO tab save (also allowed by `seo.manage`); Advertising tab save (also allowed by `ads.manage`, P5-AD-07) |
| `games.delete` | — | `/games/trash` (the Bin) | Move to bin (row menu, Publication tab, bulk delete), Restore (the Bin and the editor's read-only line), Delete forever |
| `games.publish` | — | — | Publish, Schedule, Cancel schedule, Hide, Archive, the emergency Disable and Enable, "Hide game" in the reports inbox, bulk publish and hide |
| `games.preview` | — | `/games/[gameId]/builds/[buildId]/preview` | Preview button on builds (a submission's preview needs `submissions.review`, P6-AD-03) |
| `builds.upload` | — | — | Upload ZIP or folder, Pause/Resume/Cancel, Retry a failed build or job, Stop processing (`POST …/cancel`), Set the start file (`PATCH` build). With `media.manage`, either one reads `GET /v1/admin/upload-limits` |
| `builds.activate` | — | — | Activate a build (publish a version or roll back) |
| `builds.delete` | — | — | Delete an inactive build |
| `categories.manage` | Categories | `/categories…` | Create, edit, reorder, nest, hide, feature, merge, delete |
| `tags.manage` | Tags | `/tags` | Create, edit, merge, delete |
| `collections.manage` | Collections | `/collections…` | Create, edit, order games, delete |
| `media.manage` | Media | `/media` | Upload to the library, edit alt text, delete unused media |
| `submissions.view` | Submissions, Developers | `/submissions`, `/submissions/[submissionId]` (P6-AD-02, P6-AD-03), `/developers…` (P6-AD-11) | Read submissions, scan results, notes, history and emails sent; read developers and their internal notes |
| `submissions.review` | — | `/submissions/[submissionId]/preview` (P6-AD-03) | Add notes, Request changes, Approve, Reject (P6-AD-04); download a clean file; open the private preview; Convert to draft game with `games.create` (P6-AD-05); edit a developer's internal notes (P6-AD-11) |
| `pages.manage` | Pages | `/pages…`, `/pages/trash` (the Bin) | Create, edit, publish, schedule, restore a revision, move to the bin, Restore from the bin |
| `blog.manage` | Blog posts, Blog categories, Blog tags, Blog authors | `/blog/…`, `/blog/posts/trash` (the Bin) | Posts (move to the bin, Restore from the bin), blog categories, blog tags, authors |
| `faqs.manage` | FAQs | `/faqs` | FAQ groups and questions; game and category FAQ editors |
| `navigation.manage` | Navigation | `/navigation` | Header, sidebar and footer menus |
| `homepage.manage` | Homepage | `/homepage` | Sections: order, visibility, content |
| `seo.manage` | SEO settings, Robots and sitemap, Missing metadata, Broken links | `/seo/settings`, `/seo/robots`, `/seo/missing-metadata`, `/seo/broken-links`; the editors of collections (P4-AD-02), pages (P4-AD-09) and blog posts open read only except their SEO card (decision 0025 point 3; the post editor since Phase 8, when the final docs pass found it closed to `seo.manage`) | SEO fields on games (the SEO tab), categories, tags, collections, pages and blog posts, with the index switch; **Check the sitemap again** (there is no rebuild: the sitemap is built from live data, P4-AD-05) |
| `redirects.manage` | Redirects | `/seo/redirects` | Add, edit, delete redirects |
| `ads.view` | Advertising: Ads overview, Ad providers, Placements, Ad units, Campaigns, Ad reports | `/ads`, `/ads/providers`, `/ads/placements`, `/ads/units`, `/ads/campaigns`, `/ads/reports` | Read-only (built, P5-AD-01 to 05 and 10) |
| `ads.manage` | Advertising: Ad rules, ads.txt, Consent | `/ads/providers/[providerId]`, `/ads/settings`, `/ads/ads-txt`, `/ads/consent` | Edit providers, placements, units, campaigns, ad rules and test mode, `ads.txt`, consent; **turn all ads off** and back on; save a game's Advertising tab (also allowed by `games.edit`) |
| `analytics.view` | Insights: Analytics | `/analytics…` (P7-AD-03, 04), the game Analytics tab with `games.view` too (P7-AD-05; the tab is hidden without `analytics.view`) | Read-only; the category filter also needs `games.view` (the category tree) |
| `reports.manage` | Game reports | `/inbox/game-reports` | Change status and priority, add notes, resolve |
| `contact.manage` | Contact messages | `/inbox/contact` | Change status and priority, add notes, resolve |
| `settings.manage` | Settings, Feature flags, Storage | `/system/settings/…` (Submissions, Email and Contact form from P6-AD-10), `/system/feature-flags`, `/system/storage` | Change settings, flags, maintenance mode; send a test email (P6-AD-10) |
| `admin-users.manage` | Admin users, Roles | `/system/admin-users…`, `/system/roles…` | Create and disable admins, assign roles, edit roles, reset two-factor, end sessions |
| `audit-logs.view` | Audit log | `/system/audit-log` | Read-only |

Notes:

- Some actions need **two** permissions (convert a submission needs `submissions.review` and `games.create`).
  The button shows only when the user has both; with only the first, the Decision card says converting
  needs the permission to create games (P6-AD-05).
- The **Submission Reviewer** has `games.create` but not `games.edit` (decision 0028 section 9): the game
  it converts opens read only, and its banner says "An editor with the permission to edit games finishes
  and publishes it." The API refuses its edits (`403`), which `tests/submissions.spec.ts` checks.
- The **sidebar counts** and the dashboard's "Waiting for you" card (P6-AD-08) come from
  `GET /v1/admin/inbox-counts`, open to every signed-in admin; it gives `null` for a list the admin may
  not open (`submissions.view`, `contact.manage`, `reports.manage`), and the panel asks for it only when
  the admin may open at least one of them.
- The Submissions settings screen shows the `developer-terms` page's status and link only with
  `pages.manage` too (P6-AD-10); without it the screen says only whether submissions are open.
- The **media picker** inside a form needs only that form's permission: `GET /v1/admin/media` takes
  `media.manage`, `games.edit`, `categories.manage` or `collections.manage` (`MEDIA_LIST_PERMISSIONS` in the
  API; collections from P3-BE-05). A new form
  with a picker and another permission adds that permission there. Managing the library needs
  `media.manage`, and so does the picker's "Upload a new image", which is hidden without it (P2-AD-03).
- The **category tree** (`GET /v1/admin/categories`) is read with `categories.manage` or `games.view`
  (`CATEGORY_TREE_PERMISSIONS` in the API): the game table's category filter and the editor's category
  picker need it. Every other category route still needs `categories.manage` (P2-AD-09).
- The **tag list** (`GET /v1/admin/tags`) is read with `tags.manage` or `games.edit` (`TAG_LIST_PERMISSIONS`
  in the API): the Basic tab's tag input searches it. A viewer sees a game's tags from the game itself and
  makes no tag request. Every other tag route still needs `tags.manage` (P2-AD-12).
- The game table's **bulk actions** show only those the admin may do: publish, hide and archive with
  `games.publish`, delete with `games.delete`, **Set category** with `games.edit` (P2-AD-25); **Change the
  order** needs `games.edit` (P2-AD-09).
- The **Publication tab** opens with `games.view` and shows the checklist to every viewer. Its actions show
  only with their permission: Send for review with `games.edit`, every other status change and the
  disable switch with `games.publish`; with neither, the tab says so (P2-AD-21).
- The **Maintenance mode** chip (P7-AD-07) reads the public `GET /v1/settings` (`maintenance.isEnabled`), so
  every signed-in admin sees it while the website is in maintenance; it links to the setting only with
  `settings.manage`. The Feature flags screen names who changed the flags last only with `audit-logs.view`
  too (P7-AD-08).
- The **ads status** (`GET /v1/admin/ads/status`: ads off and test mode) is read by every signed-in admin, so
  the top-bar chips **Ads off** and **Test mode** show for every role; a chip links to its screen only for an
  admin who may open it (P5-AD-01).
- A game's **Advertising tab** opens with `games.view` (`GET /v1/admin/games/{gameId}/ads` takes `games.view`
  or `ads.view`) and saves with `games.edit` or `ads.manage` (`tabEditRule('advertising')`), so an
  Advertising Manager changes that tab only (P5-AD-07).
- Screens that mix reading and changing (the game editor) open with the view permission and show fields
  read-only when the edit permission is missing.

## 4. Roles as the UI sees them

The built-in roles and their default bundles are defined in the backend doc. This table only shows which
sidebar groups a role normally ends up seeing, to help when testing screens. Every built-in role has
`games.view`, so every role sees **Catalogue** with at least Games; Media is an item of Catalogue, not a
group of its own (`apps/admin/lib/navigation.ts`). Every group is built; the table was checked against
`SYSTEM_ROLES` and `NAVIGATION` on 2026-12-17, and the role matrix asserts each role's sidebar.

| Role | Sidebar groups normally visible |
|---|---|
| Super Admin | All |
| Administrator | All except Admin users and Roles |
| Game Manager | Dashboard, Catalogue (Games, Categories, Tags, Collections, Media), Submissions, Website (Homepage), Insights, the reports Inbox, System (Jobs) |
| Content Manager | Dashboard, Catalogue (Games, Collections, Media), Website, the contact Inbox, System (Jobs) |
| SEO Manager | Dashboard, Catalogue (Games, Categories, Tags), SEO, Insights, System (Jobs) |
| Advertising Manager | Dashboard, Catalogue (Games, Media), Advertising (all nine items), Insights, System (Jobs) |
| Submission Reviewer | Dashboard, Catalogue (Games), Submissions, System (Jobs) |
| Analytics Viewer | Dashboard, Catalogue (Games), Advertising (the `ads.view` items: Ads overview, Ad providers, Placements, Ad units, Campaigns, Ad reports), Insights, System (Jobs) |

Super Admins can create custom roles on `/system/roles`. The UI needs no change for a new role, because it
only reads permissions.

Safety rules shown in the UI (and enforced by the API):

- An admin cannot remove their own `admin-users.manage` permission or disable their own account.
- The last active Super Admin cannot be disabled or lose the role.
- An admin cannot grant a permission they do not have themselves.

## 5. Route guards

Three layers, from fastest to strongest:

| Layer | Where | What it does |
|---|---|---|
| 1. Request proxy | `proxy.ts` | If the admin session cookie is missing, redirects to `/login?next=<path>` before any page code runs (every path except the sign-in screens, `robots.txt` and the health check, `lib/public-paths.ts`). It does not trust the cookie; it only checks that one exists. |
| 2. Guarded layout | `app/(panel)/layout.tsx` (server), `requireAdminSession()` in `services/session.server.ts` | Loads the real session from the API with the cookie. No valid session → redirect to `/login`. Waiting for the two-factor code (two-factor is on) → `/login/two-factor`. With two-factor off the password alone gives a full session. |
| 3. Page check | `requirePermission()` in each page (server) | Missing permission → redirect to `/no-access`. |

And always behind them: **the API** returns `401` or `403` for every call, whatever the UI did.

## 6. What an unauthorised user sees

| Situation | Result |
|---|---|
| Not signed in, opens any panel URL | Sent to `/login`. After signing in, sent back to the page they wanted. |
| Signed in, opens a URL they have no permission for | The `/no-access` screen: "You do not have access to this page. Ask a Super Admin if you need it." With a link to the dashboard. The sidebar stays, so they are not lost. |
| Signed in, lacks a permission for one action on a screen they can open | The button is not shown. Fields they cannot edit are read-only. |
| The API answers `403` anyway (permissions changed since page load) | For an action (a `POST`, `PATCH`, `PUT` or `DELETE` refused with `403 FORBIDDEN`): the error toast "You are no longer allowed to do this." (once, however many requests were refused at the same moment; not for the role and admin forms' own refusal "You can only give or take away permissions you hold yourself.", which lists `missingPermissions` and is shown in the form), and the session is loaded again at once (`router.refresh()` reruns the panel layout, which reads the session from the API), so the sidebar and the buttons follow the new permissions and a page the admin may no longer open goes to `/no-access`. The action also shows the API's own message, "You do not have permission to do this.", where it reports its errors (the form's error banner, the dialog, or an error toast with the request id). Nothing is retried. A screen that cannot load (a read refused with `403`) shows its error state, with no toast and no reload. `403 CSRF_FAILED` is not a permission change: the client fetches a fresh token once ([security.md](./security.md) section 6). Built in P8-AD-12: `onForbidden` in `services/api-client.ts`, `PermissionChangeReload` in `features/auth`. |
| An item exists but is not visible to them | The normal "not found" screen. The UI does not reveal that it exists. |

## 7. Session expiry and re-login

- Admin sessions end after a period of inactivity and after a maximum lifetime. Both values are set on the
  server. See [../backend/auth-and-permissions.md](../backend/auth-and-permissions.md).
- Shortly before the idle limit, a dialog appears: "You will be signed out in 2 minutes. Stay signed in?"
  Choosing **Stay signed in** makes one call that refreshes the session. The panel counts from the last
  answer of the API, as the server does, using the `idleTimeoutSeconds` the session answer carries. If
  nobody answers, the session is checked when it should have ended, and the `401` opens Sign in again.
- When any call returns `401 UNAUTHENTICATED`:
  1. the API client stops sending further requests;
  2. a **Sign in again** dialog opens **on top of the current page**, so unsaved form input is not lost.
     It cannot be dismissed, and the email is the signed-out admin's (the same admin signs in again);
  3. after a successful sign-in (the password, then the two-factor code if it is on), every loaded list is
     fetched again and the failed change can be saved again by the user.
- If the user reloads instead, they go to `/login?next=<path>` and return to the same page afterwards.
- **Sign out** ends the session on the server, clears the query cache and goes to `/login`.
- Three actions ask for the admin's own password again, even inside a valid session: changing their own
  password (the **Current password** field), turning their own two-factor off and replacing their recovery
  codes (a password field in the confirm dialog). A wrong password changes nothing and counts toward the
  lockout. Other sensitive actions do not ask for the password: the game's **Disable** asks for a reason,
  **Turn all ads off** for the typed word `ADS OFF` and a reason, and resetting another admin's two-factor
  (`admin-users.manage`) for a confirm only (P8-AD-01 checked this list against the API, 2026-12-17; tested
  in `session-hardening.spec.ts`, `account-two-factor.spec.ts`).

## 8. Two-factor flows

Two-factor with an authenticator app (TOTP) is **optional and off** for every new admin
([decision 0019](../decisions/0019-optional-admin-two-factor.md)). Normally an admin signs in with email and
password only. Each admin turns it on, and off, on **My account**.

### Turning it on (My account)

1. On `/account`, the **Two-factor sign-in** section shows **Off** and a **Turn on two-factor** button.
2. `/account/two-factor` (inside the panel) shows a QR code and the same secret as text, for apps that
   cannot scan, with Cancel back to My account.
3. They type the 6-digit code from the app to confirm. Two-factor is on from here, and their other
   sessions are signed out.
4. The screen shows **recovery codes once**, with Copy and Download buttons and a tick box "I have saved
   these codes". Done is disabled until the box is ticked.
5. They return to My account, which shows **On**, since when, and how many recovery codes are left.

The same wizard moves two-factor to a new phone (**Set up on a new phone**).

### Turning it off (My account)

**Turn off two-factor** opens a dialog that asks for the password again. After it, the recovery codes stop
working and sign-in needs only the email and password. A wrong password shows "That password is not
correct." and counts toward the lockout.

**Make new recovery codes** (while two-factor is on) also asks for the password, then shows ten new codes
once. The old codes stop working at once.

### Sign-in

1. Email and password on `/login`. With two-factor off, the admin goes straight to the page they asked for
   (or the dashboard).
2. With two-factor on, `/login/two-factor` asks for the 6-digit code. The input accepts paste and submits
   itself when six digits are entered.
3. A link "Use a recovery code" switches the field. A used recovery code cannot be used again; after one is
   used the screen says how many are left (the verify answer carries `recoveryCodesLeft`) before going on.

### Lost device

- The admin signs in with a recovery code, then sets two-factor up again (or turns it off) on `/account`.
- With no recovery codes left, a user with `admin-users.manage` resets their two-factor from the admin user
  screen. That turns it off: the admin signs in with the password and may turn it on again. This reset is
  recorded in the audit log.

### Messages

| Case | Message |
|---|---|
| Wrong password or unknown email | "Email or password is incorrect." The same text for both, on purpose. |
| Wrong code | "That code is not correct. Check the time on your phone and try again." |
| Too many tries (`429`) | "Too many attempts. Try again in N minutes." |
| Reset or invite link expired or already used | "This link has expired or was already used. Ask for a new one." with a link to `/forgot-password`. |
| Asked for a reset link | "If that email belongs to an admin account, a link to choose a new password is on its way. The link works for 30 minutes." The same text for every email. |
| Password step expired on the two-factor screen | "Your sign-in has expired. Please sign in again." with a link back to sign-in. |
| Account disabled or locked | "Email or password is incorrect." The API gives a disabled or locked account the same answer as a wrong password, on purpose, so the screen cannot tell them apart (backend auth-and-permissions.md sections 6 and 8). A Super Admin sees the reason in the audit log. |
