# Admin Panel — Roles and Permissions in the UI

How the admin panel **uses** permissions. The permission list itself, the role bundles and the enforcement
are owned by the backend: [../backend/auth-and-permissions.md](../backend/auth-and-permissions.md). If this
file and the backend file ever disagree, the backend file wins and this file must be fixed.

> **Status:** target design. Built in [Phase 1](./plans/phase-1-foundation.md) and extended by each phase.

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
5. If an admin's roles change while they are signed in, the new permissions apply on their next page load.

## 3. What each permission unlocks

| Permission | Sidebar items | Routes | Buttons and actions |
|---|---|---|---|
| `dashboard.view` | Dashboard | `/` | — |
| `games.view` | Games, Jobs | `/games`, all game editor tabs (read-only), build detail, `/system/jobs` | Open a game, see builds and logs |
| `games.create` | — | `/games/new` | New game, Duplicate, Convert submission to draft (with `submissions.review`) |
| `games.edit` | — | — | Save on Basic, Media, Game configuration and Content tabs; SEO tab save (also allowed by `seo.manage`) |
| `games.delete` | — | `/games/trash` | Move to Trash, Restore, Delete forever, bulk delete |
| `games.publish` | — | — | Publish, Schedule, Send for review, Hide, Archive, featured toggle, homepage placement, "Hide game" in the reports inbox, bulk publish and hide |
| `games.preview` | — | `/games/[gameId]/builds/[buildId]/preview` | Preview button on builds and submissions |
| `builds.upload` | — | — | Upload ZIP or folder, Pause/Resume/Cancel, Retry a failed build or job |
| `builds.activate` | — | — | Activate a build (publish a version or roll back) |
| `builds.delete` | — | — | Delete an inactive build |
| `categories.manage` | Categories | `/categories…` | Create, edit, reorder, nest, hide, feature, merge, delete |
| `tags.manage` | Tags | `/tags` | Create, edit, merge, delete |
| `collections.manage` | Collections | `/collections…` | Create, edit, order games, delete |
| `media.manage` | Media | `/media` | Upload to the library, edit alt text, delete unused media |
| `submissions.view` | Submissions | `/submissions…` | Read submissions, scan results, history |
| `submissions.review` | — | — | Add notes, Request changes, Approve, Reject |
| `pages.manage` | Pages | `/pages…` | Create, edit, publish, schedule, restore a revision, delete |
| `blog.manage` | Blog | `/blog/…` | Posts, blog categories, blog tags, authors |
| `faqs.manage` | FAQs | `/faqs` | FAQ groups and questions; game and category FAQ editors |
| `navigation.manage` | Navigation | `/navigation` | Header, sidebar and footer menus |
| `homepage.manage` | Homepage | `/homepage` | Sections: order, visibility, content |
| `seo.manage` | SEO settings, Robots and sitemap, Metadata report, Broken links | `/seo/settings`, `/seo/robots`, `/seo/missing-metadata`, `/seo/broken-links` | SEO fields on games, categories, tags, pages and posts; Rebuild sitemap |
| `redirects.manage` | Redirects | `/seo/redirects` | Add, edit, delete redirects |
| `ads.view` | Advertising group | `/ads`, lists under `/ads/…`, `/ads/reports` | Read-only |
| `ads.manage` | — | Provider form, `/ads/ads-txt`, `/ads/consent`, `/ads/settings` | Edit providers, placements, units, campaigns, test mode, **emergency ads off**, per-game Advertising tab |
| `analytics.view` | Analytics | `/analytics…`, game Analytics tab | Read-only |
| `reports.manage` | Game reports | `/inbox/game-reports` | Change status and priority, add notes, resolve |
| `contact.manage` | Contact messages | `/inbox/contact` | Change status and priority, add notes, resolve |
| `settings.manage` | Settings, Feature flags, Storage | `/system/settings/…`, `/system/feature-flags`, `/system/storage` | Change settings, flags, maintenance mode |
| `admin-users.manage` | Admin users, Roles | `/system/admin-users…`, `/system/roles…` | Create and disable admins, assign roles, edit roles, reset two-factor, end sessions |
| `audit-logs.view` | Audit log | `/system/audit-log` | Read-only |

Notes:

- Some actions need **two** permissions (convert a submission needs `submissions.review` and `games.create`).
  The button shows only when the user has both.
- The **media picker** inside a form needs only that form's permission. Managing the library needs
  `media.manage`.
- Screens that mix reading and changing (the game editor) open with the view permission and show fields
  read-only when the edit permission is missing.

## 4. Roles as the UI sees them

The built-in roles and their default bundles are defined in the backend doc. This table only shows which
sidebar groups a role normally ends up seeing, to help when testing screens.

| Role | Sidebar groups normally visible |
|---|---|
| Super Admin | All |
| Administrator | All except Admin users and Roles |
| Game Manager | Dashboard, Catalogue, Jobs |
| Content Manager | Dashboard, Website, Media |
| SEO Manager | Dashboard, SEO, read access to Games for the SEO tab |
| Advertising Manager | Dashboard, Advertising |
| Submission Reviewer | Dashboard, Submissions, Inbox (game reports), read access to Games |
| Analytics Viewer | Dashboard, Insights |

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
| 2. Guarded layout | `app/(panel)/layout.tsx` (server), `requireAdminSession()` in `services/session.server.ts` | Loads the real session from the API with the cookie. No valid session → redirect to `/login`. Waiting for the two-factor code → `/login/two-factor`. Two-factor not enrolled → redirect to `/two-factor/setup`, which lives in its own `(enrolment)` group with its own check so the redirect cannot loop. |
| 3. Page check | `requirePermission()` in each page (server) | Missing permission → redirect to `/no-access`. |

And always behind them: **the API** returns `401` or `403` for every call, whatever the UI did.

## 6. What an unauthorised user sees

| Situation | Result |
|---|---|
| Not signed in, opens any panel URL | Sent to `/login`. After signing in, sent back to the page they wanted. |
| Signed in, opens a URL they have no permission for | The `/no-access` screen: "You do not have access to this page. Ask a Super Admin if you need it." With a link to the dashboard. The sidebar stays, so they are not lost. |
| Signed in, lacks a permission for one action on a screen they can open | The button is not shown. Fields they cannot edit are read-only. |
| The API answers `403` anyway (permissions changed since page load) | Toast: "You are no longer allowed to do this." The session is reloaded so the UI catches up. |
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
  3. after a successful sign-in (password and two-factor code), every loaded list is fetched again and the
     failed change can be saved again by the user. If two-factor was reset meanwhile, the admin goes to
     `/two-factor/setup` and comes back to the page afterwards.
- If the user reloads instead, they go to `/login?next=<path>` and return to the same page afterwards.
- **Sign out** ends the session on the server, clears the query cache and goes to `/login`.
- Sensitive actions may ask for the password or a fresh two-factor code again even inside a valid session
  (changing own password, resetting another admin's two-factor, emergency switches). The API tells the UI
  when this is needed; the UI shows a small re-authentication dialog.

## 8. Two-factor flows

Two-factor with an authenticator app (TOTP) is required for every admin.

### First sign-in (enrolment)

1. The admin signs in with email and password.
2. They are sent to `/two-factor/setup` and cannot open anything else until they finish.
3. The screen shows a QR code and the same secret as text, for apps that cannot scan.
4. They type the 6-digit code from the app to confirm.
5. The screen shows **recovery codes once**, with Copy and Download buttons and a tick box "I have saved
   these codes". Continue is disabled until the box is ticked.
6. They land on the dashboard.

### Normal sign-in

1. Email and password on `/login`.
2. `/login/two-factor` asks for the 6-digit code. The input accepts paste and submits itself when six digits
   are entered.
3. A link "Use a recovery code" switches the field. A used recovery code cannot be used again; after one is
   used the screen says how many are left (the verify answer carries `recoveryCodesLeft`) before going on.

### Lost device

- The admin signs in with a recovery code, then re-enrols on `/account`.
- With no recovery codes left, a user with `admin-users.manage` resets their two-factor from the admin user
  screen. The next sign-in goes through enrolment again. This reset is recorded in the audit log.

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
