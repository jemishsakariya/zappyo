# Frontend — Start Here

This folder is the knowledge base for the **public website** of Zappyo: the site where visitors find and
play games. Read [../README.md](../README.md) first. It holds the working rule
(read → plan → code → test → update kyp) that applies to everything here.

> **Current state (update when it changes):** Phase 1 is done (2026-12-05,
> [plan](./plans/phase-1-foundation.md)): the `apps/web` skeleton and tooling, the design tokens, fonts and
> base components in `packages/ui` with the gallery, the API client, settings service and cache tags, route
> helpers, the theme switch, the security headers with a report-only CSP (enforced since P8-FE-07), the site shell and the 404, error
> and placeholder home pages. Phase 2 ([plan](./plans/phase-2-game-management.md)) has built P2-FE-01 to
> P2-FE-14: the `packages/game-adapters` player (state machine, adapters, checks, host messenger, frame
> builder, React stage), the `packages/game-sdk` script and the minimal `/games/{slug}` page. Only P2-FE-15
> (sign-off with real builds) is open; it waits for the owner's Construct build, a Unity WebGL build with
> the decompression fallback and one made with our Unity bridge (Unity plays with Brotli files, from an
> open-source build, and with Gzip and no compression, re-packed from it, 2026-12-15). Phase 3 is done (2026-12-16, [plan](./plans/phase-3-public-experience.md)): the real homepage from admin
> sections, the list, category, tag, collection and search pages, the full game page with votes, favorites,
> share and the ad slots, favorites and recently played on the device and synced to a player account, the
> account pages, the responsive and accessibility passes, all tested in CI, with the performance baseline in
> [performance.md](./performance.md) section 11.

## What "frontend" covers

| Code | What it is |
|---|---|
| `apps/web` | The public website. Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui. |
| `packages/ui` | Shared React components and the design tokens. Also used by the admin panel. |
| `packages/game-adapters` | The game player core and the adapters that load each kind of game. Used by the website and by admin preview. |
| `packages/game-sdk` | The optional JavaScript SDK a game developer can add to a game. |
| `packages/ad-providers` | Ad provider adapters (AdSense, H5 Games Ads, internal promos). |

The admin panel has its own folder: [../adminpanel/README.md](../adminpanel/README.md).
The API and worker have theirs: [../backend/README.md](../backend/README.md).

## The three rules that shape the frontend

1. **The prototype is the visual source of truth.** The owner gave a clickable prototype. The real site must
   look and feel like it. See [prototype-reference.md](./prototype-reference.md) and
   [ui-ux-design-system.md](./ui-ux-design-system.md).
2. **Content is rendered on the server.** Titles, descriptions, categories, navigation and blog text are in
   the HTML that the server sends. This is what makes SEO work. See
   [routing-and-rendering.md](./routing-and-rendering.md) and [seo.md](./seo.md).
3. **A game is untrusted code.** It runs in a sandboxed iframe on its own host under the game domain and loads only
   after the visitor presses Play. See [game-player.md](./game-player.md) and [security.md](./security.md).

## Reading order

| # | File | Read it to learn |
|---|---|---|
| 1 | [prototype-reference.md](./prototype-reference.md) | What the owner wants on each screen, and how each block maps to a real route and component |
| 2 | [ui-ux-design-system.md](./ui-ux-design-system.md) | Colours, type, spacing, every component and its states. The consistency document. |
| 3 | [folder-structure.md](./folder-structure.md) | Where each kind of frontend file goes |
| 4 | [conventions.md](./conventions.md) | How we write frontend code |
| 5 | [routing-and-rendering.md](./routing-and-rendering.md) | Every public URL, how it renders and how it is cached |
| 6 | [seo.md](./seo.md) | Metadata, sitemaps, structured data, indexing rules |
| 7 | [game-player.md](./game-player.md) | The player, the adapters, the Game SDK and the message protocol |
| 8 | [ads-and-consent.md](./ads-and-consent.md) | Ad slots, ad providers, consent |
| 9 | [performance.md](./performance.md) | Speed targets and the rules that keep pages fast |
| 10 | [security.md](./security.md) | Frontend security rules |
| 11 | [testing.md](./testing.md) | What we test on the frontend and how |

You do not need all of them for every task. Read 1–4 always. Read the others when your task touches them.

## Map of this folder

```text
kyp/frontend/
├── README.md                  ← you are here
├── prototype-reference.md     The prototype, screen by screen, mapped to the real build
├── ui-ux-design-system.md     Tokens, components, states, accessibility
├── folder-structure.md        Inside apps/web and the four frontend packages
├── conventions.md             Frontend coding rules
├── routing-and-rendering.md   Routes, rendering modes, cache tags
├── seo.md                     Technical SEO rules
├── game-player.md             Player state machine, adapters, SDK, postMessage protocol
├── ads-and-consent.md         Ad placements, provider adapters, consent
├── performance.md             Core Web Vitals targets and rules
├── security.md                Frontend security
├── testing.md                 Frontend test strategy
├── decisions/                 Decisions that only affect the frontend (FE-NNNN)
├── plans/                     Frontend steps for each of the 8 phases
└── prototype/                 The owner's prototype files and screenshots (reference only)
```

## Facts to keep in mind

| Fact | Value |
|---|---|
| Dev port of the website | `3000` (admin is `3001`, API is `4000`) |
| How the browser reaches the API | Same origin, under `/api/*`. No cross-origin calls. |
| How server components reach the API | Directly, over the private network |
| What the website must never touch | The database and the storage. All data comes through the API. |
| Where a game runs | `https://{gameKey}.<GAME_DOMAIN>/{buildId}/<entryPoint>` inside a sandboxed iframe |
| Player session cookie | `__Host-zappyo_session` (HTTP-only; JavaScript cannot read it) |
| Anonymous votes | The API's `__Host-zappyo_voter` cookie (HTTP-only), set with a visitor's first vote |
| Anonymous favorites and recently played | `localStorage` on the visitor's device |
| Brand | **Zappyo**. The prototype's "freeonlinegames / fog" is a placeholder. |

## What is in each phase for the frontend

| Phase | Frontend work | Plan |
|---|---|---|
| 1 | App skeleton, design tokens, base UI components, layout shell, theme switch, API client | [plan](./plans/phase-1-foundation.md) |
| 2 | Game player core, adapters, Game SDK v1, a minimal game page that runs real builds | [plan](./plans/phase-2-game-management.md) |
| 3 | Homepage, listing pages, full game page, search, favorites, recently played, accounts | [plan](./plans/phase-3-public-experience.md) |
| 4 | Metadata, sitemaps, robots, structured data, CMS pages, blog, FAQ, dynamic navigation | [plan](./plans/phase-4-seo-cms.md) |
| 5 | Ad slots, ad provider adapters, consent, in-game ads through the SDK | [plan](./plans/phase-5-advertising.md) |
| 6 | `/submit-game`, contact form, game report dialog | [plan](./plans/phase-6-developer-submissions.md) |
| 7 | Analytics event client, optional Google Analytics, real trending and popular data | [plan](./plans/phase-7-analytics-admin.md) |
| 8 | Performance, accessibility, cross-browser testing, error monitoring | [plan](./plans/phase-8-production-hardening.md) |

## When you change frontend code, update

| You changed… | Update… |
|---|---|
| A colour, size, component or state | [ui-ux-design-system.md](./ui-ux-design-system.md) |
| A route, its rendering mode or cache tags | [routing-and-rendering.md](./routing-and-rendering.md) |
| Metadata, sitemap or structured data | [seo.md](./seo.md) |
| The player, an adapter, the SDK or a message | [game-player.md](./game-player.md) |
| An ad slot, provider adapter or consent flow | [ads-and-consent.md](./ads-and-consent.md) |
| A folder or package layout | [folder-structure.md](./folder-structure.md) |
| An important frontend choice | A new record in [decisions/](./decisions/README.md) |
| Any planned step | The plan file in [plans/](./plans/README.md) |
