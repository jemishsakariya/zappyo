# Admin Panel — Start Here

This folder is the `kyp` for the Zappyo admin panel. Read the root [kyp/README.md](../README.md) first, then
this file.

> **Current state (update this line when it changes):** Phase 1 is done (2026-12-05). `apps/admin` has: the app
> skeleton, its security headers and the API client, the server-state cache, the sign-in screen, the two-factor challenge, the two-factor setup wizard, the route guards and sign-out, session expiry handling, forgot and reset password, the permission helper, the layout shell, the feedback building blocks, the status badge, the DataTable, the form building blocks, the admin users screens, roles, My account, the welcome dashboard and the Phase 1 browser test suite (P1-AD-01 to 22), all tested in CI. See [Phase 1 — Foundation](./plans/phase-1-foundation.md). [Phase 2](./plans/phase-2-game-management.md) added the catalogue: categories, tags, the media library, the games list, the game editor and its tabs, build upload, status, history, preview, activation and deletion, publication, duplicate and the bin, bulk actions, the games settings and the dashboard counts (P2-AD-01 to P2-AD-26), with the admin-driven end-to-end scenarios. Only P2-AD-24's Unity scenarios (3 and the Unity variants of 4 and 5) pass in CI with an open-source Unity 6 build (2026-12-15), so every Phase 2 admin step is ticked. [Phase 3](./plans/phase-3-public-experience.md) is done (2026-12-16): the homepage section editor with its fifteen section types and the game picker, collections, featuring games and categories, View on site, the player settings (registration, ratings, saved games) and the Phase 3 end-to-end suite (P3-AD-01 to P3-AD-10), all tested in CI. [Phase 4](./plans/phase-4-seo-cms.md) is in progress: the SEO fields card and its search preview (P4-AD-01), the SEO tab of games with the SEO card on categories, tags and collections (P4-AD-02), the SEO settings (P4-AD-03), the redirects with the slug warning that says the old address redirects (P4-AD-04), robots and sitemap (P4-AD-05), the missing metadata report (P4-AD-06), the broken links report (P4-AD-07), the pages table (P4-AD-08), the page editor with preview, publishing and scheduling (P4-AD-09), the revision history (P4-AD-10), the blog posts table (P4-AD-11), and the blog post editor with the internal link picker, preview, publishing, scheduling and revisions (P4-AD-12), the blog categories, tags and authors (P4-AD-13), the FAQ editor with the FAQ groups screen (P4-AD-14), the FAQs of games and categories in their editors (P4-AD-15), and the navigation menus (P4-AD-16). [Phase 6](./plans/phase-6-developer-submissions.md) is in progress: the notes thread and the status timeline that the submission, contact and game report screens share (P6-AD-01), the contact and game reports inboxes with Hide game (P6-AD-06, P6-AD-07), the sidebar counts and the dashboard's "Waiting for you" card (P6-AD-08), the Submissions, Email and Contact form settings with the games list's address check filter (P6-AD-10) the developers list and detail (P6-AD-11), the submissions queue (P6-AD-02), the submission review screen with the private preview on its own route (P6-AD-03), the review actions with their email previews (P6-AD-04), convert to draft game with the editor's "Created from a submission" banner (P6-AD-05) and the Phase 6 browser suite with the Submission Reviewer in the role matrix (P6-AD-09): every Phase 6 admin step is built and tested. [Phase 8](./plans/phase-8-production-hardening.md) is in progress (2026-12-17): the role matrix covers every route, write and gated button for every role and a custom role (P8-AD-01); the session, lockout and re-authentication checks (P8-AD-02); the tablet and phone projects, with two layout fixes (P8-AD-04, real devices open); the security review's automated checks (P8-AD-05); per-route JavaScript budgets and the timings on the large catalogue (P8-AD-07, done); the accessibility audit's automated part, axe on every route and the ten main flows by keyboard alone in three browsers, with the fixes they found (P8-AD-03, the screen-reader pass open); the API-outage and screenshot checks (P8-AD-08); and the first [admin guide](./admin-guide.md) (P8-AD-09, the outside reader's walkthrough open).

## What the admin panel is

The admin panel is where Zappyo staff run the whole platform **without touching source code**. An admin can
upload a game ZIP, watch it being processed, preview it safely, fill in its details, publish it, and later
upload a new version or roll back. The same panel manages categories, pages, the blog, SEO, ads, developer
submissions, analytics and settings.

| | |
|---|---|
| **Code** | `apps/admin` (package `@zappyo/admin`) |
| **Runs on** | Its own subdomain, for example `admin.<site domain>`. Dev port `3001`. |
| **Built with** | Next.js 16, React 19, Tailwind v4, shadcn/ui from `packages/ui`, TanStack Table, React Hook Form + shared Zod schemas, Recharts, dnd-kit, TipTap with a DOMPurify viewer (AD-0010), our own upload client (AD-0009) |
| **Talks to** | Only the API, at the same origin under `/api/*`. Never the database. Never storage directly, except browser uploads through signed URLs the API issues. |
| **Indexed by search engines** | Never. |

## Who uses it

| Role | Typical work |
|---|---|
| Super Admin | Everything, including admin users, roles and settings |
| Administrator | Day-to-day management of the whole platform |
| Game Manager | Games, builds, categories, tags, collections, media |
| Content Manager | CMS pages, blog, FAQs, navigation, homepage |
| SEO Manager | SEO settings, redirects, robots, metadata reports |
| Advertising Manager | Ad providers, placements, campaigns, consent |
| Submission Reviewer | Developer submissions and reports |
| Analytics Viewer | Read-only dashboards and reports |

Most users are **not technical**. Every screen must be clear without training: plain labels, helpful
errors, and no action that breaks the site by accident.

## Reading order

| # | File | Read it to learn |
|---|---|---|
| 1 | [../project-understanding.md](../project-understanding.md) | What Zappyo is and what it must do |
| 2 | [../conventions.md](../conventions.md) | Rules for all code |
| 3 | [folder-structure.md](./folder-structure.md) | Where every admin file lives |
| 4 | [conventions.md](./conventions.md) | The one way we build lists, forms and actions |
| 5 | [ui-ux.md](./ui-ux.md) | How every admin screen looks and behaves |
| 6 | [screens.md](./screens.md) | Every screen, its route, its permission and its phase |
| 7 | [game-management-flow.md](./game-management-flow.md) | The most important journey: upload → preview → publish → roll back |
| 8 | [roles-and-permissions.md](./roles-and-permissions.md) | How the UI uses permissions |
| 9 | [security.md](./security.md) | How the admin panel is protected |
| 10 | [testing.md](./testing.md) | What we test and how |
| 11 | [decisions/README.md](./decisions/README.md) | Admin-only technical decisions |
| 12 | [plans/README.md](./plans/README.md) | The step-by-step work for each phase |
| — | [admin-guide.md](./admin-guide.md) | The guide for the people who use the panel (not for building it) |

## Map of this folder

```text
kyp/adminpanel/
├── README.md                    ← you are here
├── folder-structure.md          The inside of apps/admin
├── conventions.md               Admin code patterns
├── ui-ux.md                     Admin look, layout and behaviour rules
├── screens.md                   Catalogue of every screen
├── game-management-flow.md      The upload-to-publish journey
├── roles-and-permissions.md     Permissions in the UI
├── security.md                  Admin-panel security
├── testing.md                   Admin test strategy
├── admin-guide.md               The plain-language guide for admins, with guide-images/
├── decisions/                   AD-NNNN decision records
└── plans/                       Admin steps for each of the 8 phases
```

## Related docs outside this folder

| Topic | File |
|---|---|
| The API the panel calls | [../api-design.md](../api-design.md) (rules) and [../backend/api-design.md](../backend/api-design.md) (endpoints) |
| Login, sessions, the permission list | [../backend/auth-and-permissions.md](../backend/auth-and-permissions.md) |
| What happens to an uploaded game | [../backend/game-pipeline.md](../backend/game-pipeline.md) |
| Design tokens and base components | [../frontend/ui-ux-design-system.md](../frontend/ui-ux-design-system.md) |
| The game player used in the preview | [../frontend/game-player.md](../frontend/game-player.md) |
| Words and status values | [../glossary.md](../glossary.md) |

## Rules that never change for the admin panel

1. **The API is the real gate.** The UI hides what a user may not do, but it never decides security.
2. **No business logic in components.** Components show data and call hooks. Rules live in the API.
3. **One pattern each** for list screens, forms and destructive actions. See [conventions.md](./conventions.md).
4. **Every screen has four states:** loading, success, empty, error.
5. **Untrusted content stays untrusted.** Uploaded games and submitted text never run or render with admin
   privileges. See [security.md](./security.md).
6. **No third-party scripts.** No ad code, no analytics tags, no CDN scripts in the admin panel.
7. **Nothing is hardcoded** that an admin should be able to change.
