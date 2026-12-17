# Admin Panel — Start Here

This folder is the `kyp` for the Zappyo admin panel. Read the root [kyp/README.md](../README.md) first, then
this file.

> **Current state (update this line when it changes, checked against the code 2026-12-17):** every admin
> screen of Phases 1 to 7 is built and tested in CI: the 98 routes are in [screens.md](./screens.md), and each
> is opened by the role matrix for every role, scanned by axe in both themes and checked for its headers and
> its error state. The people who use the panel have their own guide: **[admin guide](./admin-guide.md)**.
>
> | Phase | Admin plan status |
> |---|---|
> | 1 Foundation | Done (2026-12-05) |
> | 2 Game management | Every step ticked and tested (P2-AD-24's Unity scenarios with an open-source Unity 6 build, 2026-12-15); the plan stays In progress until the root phase review P2-PL-07 |
> | 3 Public experience | Done (2026-12-16) |
> | 4 SEO and CMS | Done (2026-12-16) |
> | 5 Advertising | Blocked: the real consent tool (P5-AD-09) and the providers' report numbers (P5-AD-10) wait for the owner and the providers; every other step is done and tested |
> | 6 Developer submissions | Blocked: every step built and tested; only real email delivery waits for the owner's Gmail details |
> | 7 Analytics and administration | Blocked: built and tested; ad revenue numbers wait for the providers, the per-region consent rule for the legal review |
> | 8 Production hardening | In progress. Done and tested: the role matrix on every route, write and gated control (P8-AD-01), session hardening (P8-AD-02), the security review's automated checks (P8-AD-05), the JavaScript budgets and the large-catalogue timings (P8-AD-07). Automated part built and tested, a manual part open: the accessibility audit (P8-AD-03, the screen-reader pass), the tablet and phone projects (P8-AD-04, a real phone and tablet), the consistency sweep (P8-AD-08, the screen-by-screen checklist), the admin guide (P8-AD-09, an outside reader's walkthrough). Blocked on the owner: the admin host's protection (P8-AD-06) and the run on the production stack (P8-AD-10) |
>
> Known gaps, not built: an SEO Manager cannot open a blog post's editor, so cannot reach a post's SEO card
> ([roles-and-permissions.md](./roles-and-permissions.md) section 3); no bin or Undo for
> deleted pages and posts ([conventions.md](./conventions.md) section 4); the upload's size message does not
> link to the upload settings; no "a desktop is recommended" note on phones ([ui-ux.md](./ui-ux.md) section 14);
> no session reload after an unexpected `403` (roles-and-permissions.md section 6); the developer screen shows
> a developer's website as a plain link ([security.md](./security.md) section 15).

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
