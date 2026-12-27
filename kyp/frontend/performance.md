# Frontend Performance

The speed targets for the public website and the rules that keep pages fast.

> **Status:** the rules apply since Phase 1; the budgets and the Lighthouse gates run in CI since P8-FE-02
> ([plans/phase-8-production-hardening.md](./plans/phase-8-production-hardening.md)). Checked against the
> code in P8-FE-10 (2026-12-17). Open: the measurement on the production build behind the CDN (P8-FE-01).
> Where a rule below is not built, it says so.

## 1. Targets

Core Web Vitals, measured on real visits at the **75th percentile**, on phones and on desktop:

| Metric | Meaning | Target |
|---|---|---|
| **LCP** — Largest Contentful Paint | When the main content is visible | 2.5 seconds or less |
| **INP** — Interaction to Next Paint | How quickly the page reacts to a tap or click | 200 milliseconds or less |
| **CLS** — Cumulative Layout Shift | How much the page jumps while loading | 0.1 or less |

Two more things we watch:

| Metric | Target |
|---|---|
| TTFB (time to first byte) for cached pages | Under 0.8 seconds |
| JavaScript sent on first load (compressed) | See the budget in section 5 |

**Landing page speed and game download time are measured separately.** A Unity game can be tens of
megabytes. That download starts only after the visitor presses Play and is not part of the page's Core Web
Vitals. We track it on its own as "game load duration".

## 2. What usually hurts each metric, and our rule

| Metric | Usual cause | Our rule |
|---|---|---|
| LCP | A big hero image loaded late | The LCP image (hero on home, artwork on the game page, first row of cards on lists) is loaded with priority and the right size. Everything else is lazy. |
| LCP | Slow server | Pages render per request from API data kept in the tagged data cache (FE-0012); static assets come through the CDN. |
| LCP | Fonts blocking text | Self-hosted fonts with `font-display: swap` and a size-adjusted fallback. |
| INP | Too much JavaScript on the main thread | Server components by default; small client islands; no heavy library in the shell. |
| INP | Slow handlers | Handlers do little. Heavy work is deferred or moved off the main thread. |
| CLS | Images without dimensions | Every image has width and height or an aspect-ratio box. |
| CLS | Ads arriving late | Every ad slot reserves its size. |
| CLS | Content that appears after hydration | Islands reserve their space (the header's account corner); the homepage's personal sections show only when there is a game in them. |
| CLS | Font swap | The fallback font is size-adjusted to match. |

## 3. Images

- Always `next/image`. Never a bare `<img>` for content.
- **Formats:** the worker writes every variant in WebP and AVIF with `sharp`; the CDN serves them. The
  website draws the WebP variants only: `next/image` draws one `<img>`, so AVIF would need a `<picture>`
  element ([FE-0023](./decisions/FE-0023-game-images-pick-their-media-variant.md)).
- **Responsive:** every image sets `sizes` so the browser picks the right width. Examples:

| Image | `sizes` |
|---|---|
| Game tile (default 118px grid) | About `120px`; `240px` for a 2×2 tile |
| Game card in a 180px grid | `(max-width: 640px) 45vw, 200px` |
| Hero artwork | `(max-width: 900px) 100vw, 60vw` |
| Small thumbnails (56–72px) | Fixed pixel size |

- **Variants:** game images use the loader of [FE-0023](./decisions/FE-0023-game-images-pick-their-media-variant.md):
  each `srcset` width maps to the smallest media variant (`w320`, `w640`, `w1280`) that covers it, never
  wider than the URL the API gave. They do not go through the Next.js image optimizer.
- **Priority:** only the LCP image of a page gets `priority`. Never more than one or two per page.
- **Lazy:** everything below the fold loads lazily.
- **Placeholder:** the category swatch colour fills the box until the image arrives. No blurry data URLs
  for hundreds of tiles.
- **Dimensions:** the API gives width and height with every image; the box is fixed before the image loads.
- **No giant originals:** the website never requests the uploaded original for a thumbnail.
- **Animated previews** (GIF or video on hover): not built. The website shows no animated preview; if one
  is added, it loads only on hover or focus, only on devices with a mouse, and never on a data-saver
  connection.

## 4. Fonts

- Two families: Bricolage Grotesque and JetBrains Mono, self-hosted with `next/font/local`
  (`apps/web/lib/fonts.ts`; the files come from the `@fontsource-variable` packages).
- Both are variable fonts, one Latin file each: Bricolage Grotesque covers weights 400–800, JetBrains Mono
  (a few small labels only) is declared for 400–500.
- `font-display: swap`, with a size-adjusted fallback so swapping does not move the layout.
- Both files are preloaded (`next/font`'s default; P8-FE-03 kept it, as both appear above the fold).
- No request to a third-party font host at runtime.

## 5. JavaScript budget

Measured as the gzipped size of every `<script src>` in the page's HTML, production build; scripts marked
`nomodule` (old-browser polyfills, never downloaded by a modern browser) are left out. The budget was set in
P8-FE-02 from the built website ([FE-0033](./decisions/FE-0033-javascript-budget-and-lighthouse-gates.md));
the first figure, 110 kB shared, was below what React and Next.js alone weigh (about 131 KiB).

| Part | Budget (gzipped) |
|---|---|
| JavaScript shared by every page (framework, shell, consent, analytics client) | 240 KiB or less |
| Extra JavaScript for any other page (list pages, home, search, the blog) | 30 KiB or less |
| Extra JavaScript for the game page **before** Play | 40 KiB or less |
| The player core, loaded on Play | Loaded on demand, not counted above. As built (P2-FE-13, changed at P3-PL-05): part of the game page's own code, loaded with that page only and rendered on the server in place (no `next/dynamic`, whose streamed placeholder shifted the page); so it is counted in the game page's 40 KiB ([FE-0020](./decisions/FE-0020-minimal-game-page-cache-index-and-player-loading.md)) |
| Ad and consent scripts | Third-party; loaded after the page is interactive and only with consent |

`pnpm js:budget` (`scripts/javascript-budget.ts`, `scripts/src/lighthouse/javascript-budget.ts`) measures
the homepage, a category, the game page, search, the blog and a blog post on a running website and fails
over budget; CI runs it in the Lighthouse job. The numbers are in section 11.

Rules:

- Do not import a large library for a small job. Check the size before adding a dependency.
- Import only what is used (`import { Heart } from 'lucide-react'`, never the whole set).
- Code that only some visitors need is loaded on demand with dynamic import: the report
  dialog and the phone drawer load on their first opening (P8-FE-02), and stay mounted after it.
- Each package and app says which of its files have side effects (`"sideEffects"` in `package.json`), so a
  feature's `index.ts` does not pull its unused components into every page.
- No client-side data library and no global state library in the shell.
- Third-party scripts are added by their adapter after the page has loaded and only when allowed
  (`loadScriptOnce` in `@zappyo/ad-providers`, `features/bot-check/lib/turnstile-script.ts`,
  `features/analytics/providers/google-analytics.ts`), never in `<head>` and never blocking. `next/script`
  is not used.

## 6. Lazy loading

| Thing | When it loads |
|---|---|
| The game iframe | Only after Play |
| The player core JavaScript | With the game page, rendered on the server, so the Play screen is in the HTML (FE-0020); the game's own files only after Play |
| Images below the fold | When they near the viewport |
| Ad slots | When they near the viewport and consent allows |
| "More like this", "Popular right now" | Fetched in parallel with the game (`Promise.all`) and rendered in the same pass; a failed read leaves the block out. No page streams a block with `Suspense` today |
| Dialogs and menus | The report dialog and the phone drawer on first open (P8-FE-02); the other dialogs and menus come with their page |
| Routes | Next.js's default: links in view are prefetched. Limiting prefetch on dense grids is not built |

## 7. Rendering and caching

- Public pages are static with on-demand refresh. See
  [routing-and-rendering.md](./routing-and-rendering.md).
- Slow, non-essential blocks may be wrapped in `Suspense` (after the page has decided it exists, FE-0013);
  none is today, because every page's reads are cached and run in parallel. A non-essential read that
  fails is left out rather than failing the page.
- Independent requests run in parallel.
- Navigation, settings and categories are fetched once per render and cached with tags.
- Visitor-specific data is fetched in the browser after the page is shown and never blocks rendering.
- The HTML document is rendered per request from cached API data and is not cached at the CDN
  ([FE-0012](./decisions/FE-0012-dynamic-pages-over-a-tagged-data-cache.md)); static assets have
  long-lived immutable cache headers.

## 8. Layout stability checklist

- Header 64px, sidebar width, and footer are fixed from the first paint.
- The sidebar's saved open/collapsed state is applied before paint (same tiny inline script as the theme),
  so the content does not jump after hydration.
- Tile grids have fixed row heights; cards have aspect-ratio boxes.
- The player stage has its aspect ratio from the server.
- Ad slots reserve their size; a disabled slot renders nothing from the server, so it reserves nothing.
- Skeletons have the same size as the content they replace.
- Toasts and dialogs are overlays; they never push content.

## 9. How we measure

| When | Tool | What |
|---|---|---|
| While developing | Browser dev tools, Lighthouse on a throttled phone profile | LCP, CLS, long tasks, bundle size |
| In CI (Lighthouse job) | `pnpm lighthouse` (Lighthouse CI) on the homepage, a category page, a game page before Play, search and a blog post, phone and desktop profiles, three runs each, against a production build with the demo catalogue (and its demo blog post), admin test mode and the placements on, so the slots are filled by the test provider (decision 0024) | Scores, LCP, CLS and TBT in the job summary and the `lighthouse-report` artifact. Since P8-FE-02 ([FE-0033](./decisions/FE-0033-javascript-budget-and-lighthouse-gates.md)) LCP over 2.5 s, CLS over 0.1 and an accessibility score under 0.95 fail the job; TBT over 200 ms and a performance score under 0.9 warn (they follow the machine's CPU) |
| In CI (Lighthouse job, before Lighthouse) | `pnpm js:budget` on six pages of the same build | The JavaScript budget of section 5; over budget fails the job. A big import added to the shell on purpose failed it (P8-FE-02) |
| In CI | Playwright layout-shift check | CLS on key pages with ads on |
| In production | No real-user monitoring of web vitals: the owner chose none at P7-PL-01 (decision 0030; P7-FE-05 dropped) | — |
| In production | Search Console's Core Web Vitals report | Google's field data |
| Separately | The player reports "game load duration" and failures per game (`game_load_success` with `loadMs`, `game_load_failure`, P7-FE-03) | Which games are slow or broken |

Lab numbers guide development. Search Console's field data is the field check of the targets.

The analytics client itself costs the page little (P7-FE-01): it waits for the page's effects, sends at
most one request a second (a batch of up to 20 events, `keepalive`), uses `sendBeacon` when the page is
hidden or left, never retries and never throws.

## 10. Checklist per page

- [ ] The LCP element is known, loads with priority, and has the right `sizes`.
- [ ] No image without dimensions. No ad without a reserved box.
- [ ] No client component that could be a server component.
- [ ] No new dependency without checking its size.
- [ ] On-demand code is dynamically imported.
- [ ] Non-essential blocks stream with `Suspense`.
- [ ] Lighthouse on a throttled phone profile: LCP under 2.5 s, CLS under 0.1, no long task over 200 ms
      caused by our code.
- [ ] Checked in both themes and with the sidebar open and collapsed.

## 11. Baseline (P3-PL-03, 2026-12-16)

The first `pnpm lighthouse` run: a production build of the website with the 40-game demo catalogue
(`pnpm db:seed:demo`) and the empty ad slots drawn, in the development container. Medians of three runs; the
phone profile is Lighthouse's default throttled mobile one.

| Page | Profile | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|---|
| Homepage | Phone | 96 | 100 | 100 | 63 | 1.2 s | 0.000 | 236 ms |
| Category page | Phone | 98 | 100 | 100 | 63 | 1.2 s | 0.000 | 177 ms |
| Game page (before Play) | Phone | 97 | 100 | 100 | 66 | 1.2 s | 0.001 | 189 ms |
| Homepage | Desktop | 100 | 100 | 100 | 63 | 0.3 s | 0.000 | 8 ms |
| Category page | Desktop | 100 | 100 | 96 | 63 | 0.3 s | 0.000 | 1 ms |
| Game page (before Play) | Desktop | 100 | 100 | 100 | 66 | 0.3 s | 0.000 | 1 ms |

- Every page meets LCP and CLS on both profiles. The phone homepage's blocking time (median 205 ms in the
  assertion's own runs, 236 ms in the run shown) is just over the 200 ms target: a warning to look at before
  Phase 8 makes it a gate.
- SEO is low only because development and CI builds send `noindex` (the "page is blocked from indexing"
  audit); production does not.
- Each CI run prints the same table in its job summary; these numbers are the reference to compare with.

**Phase review (P3-PL-05, 2026-12-16).** CI's run on commit acd14ef measured a layout shift of 0.137 on the
phone game page (LCP 2.8 s, performance 90): the player came through `next/dynamic`, so the server streamed
a placeholder first and the taller player later. The gate takes the median of three runs and let it
through; the table's middle run showed it. Fixed by importing the player directly (FE-0020 update). The
local run after the fix:

| Page | Profile | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|---|
| Homepage | Phone | 99 | 100 | 100 | 63 | 0.9 s | 0.000 | 144 ms |
| Category page | Phone | 98 | 100 | 100 | 63 | 1.2 s | 0.000 | 170 ms |
| Game page (before Play) | Phone | 96 | 100 | 100 | 66 | 1.2 s | 0.001 | 224 ms |
| Homepage | Desktop | 100 | 100 | 100 | 63 | 0.3 s | 0.000 | 2 ms |
| Category page | Desktop | 100 | 100 | 96 | 63 | 0.3 s | 0.000 | 13 ms |
| Game page (before Play) | Desktop | 100 | 100 | 100 | 66 | 0.3 s | 0.000 | 9 ms |

**JavaScript, checked by hand at the end of Phase 3** (section 5 asks for this before Phase 8): the gzipped
size of every `<script src>` a page loads, production build. Every page loads **279 KiB**; the game page
**293 KiB** (14 KiB more, within its 40 kB). The shared part is **far over the 110 kB budget**. Of it, the
framework (React DOM, the Next.js router and runtime) is about 155 KiB, Zod and the schemas the website
uses about 54 KiB, and the rest is our components, Radix and the icons. The review also found every admin
schema in the website's bundle, because `@zappyo/validation` did not say it has no side effects; with
`"sideEffects": false` they are gone (5 KiB). Bringing the shared JavaScript within budget, or changing the
budget with a decision record, is P8-FE-02 (plan note there). The Lighthouse numbers above stay within
target meanwhile.


## 12. Phase 8: measured, fixed and audited (P8-FE-01 to P8-FE-03, 2026-12-17)

**JavaScript** (`pnpm js:budget`, production build, gzipped, polyfills marked `nomodule` left out; the
"before" run kept the shared part and the game page):

| Page | Before | After | Own extra | Budget for the extra |
|---|---|---|---|---|
| Shared by every page | 276.7 KiB | 228.0 KiB | — | 240 KiB shared |
| Homepage | — | 232.2 KiB | 4.2 KiB | 30 KiB |
| Category page | — | 231.5 KiB | 3.5 KiB | 30 KiB |
| Game page (before Play) | 283.4 KiB | 248.7 KiB | 20.7 KiB | 40 KiB |
| Search | — | 231.0 KiB | 3.0 KiB | 30 KiB |
| Blog, blog post | — | 231.3 KiB | 3.3 KiB | 30 KiB |

What changed: `"sideEffects"` in `apps/web/package.json` (276.7 to 243.0 KiB shared: each feature's
`index.ts` had pulled all its client components into every page); the phone drawer and the report dialog
load on their first opening (to 228.0 KiB). What is left of the shared part: React, React DOM and the
Next.js runtime (about 131 KiB), Zod (about 34 KiB, used by every form and every API answer the browser
checks; the next large saving if one is needed), the shared schemas, our shell, Radix and `tailwind-merge`.

**Lighthouse** (`pnpm lighthouse`, local production build with the demo catalogue, the ad slots filled by
the test provider, the middle of three runs; SEO is low only because every environment but production
sends `noindex`):

| Page | Profile | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|---|
| Homepage | Phone | 96 | 100 | 100 | 69 | 1.1 s | 0.000 | 237 ms |
| Category page | Phone | 99 | 100 | 100 | 69 | 1.1 s | 0.000 | 101 ms |
| Game page (before Play) | Phone | 97 | 100 | 100 | 69 | 1.2 s | 0.001 | 186 ms |
| Search | Phone | 98 | 100 | 100 | 66 | 1.1 s | 0.000 | 167 ms |
| Blog post | Phone | 100 | 100 | 100 | 69 | 0.9 s | 0.000 | 92 ms |
| Homepage | Desktop | 100 | 100 | 100 | 69 | 0.3 s | 0.000 | 2 ms |
| Category page | Desktop | 100 | 100 | 100 | 69 | 0.3 s | 0.000 | 7 ms |
| Game page (before Play) | Desktop | 100 | 100 | 100 | 69 | 0.3 s | 0.000 | 1 ms |
| Search | Desktop | 100 | 100 | 100 | 66 | 0.3 s | 0.000 | 23 ms |
| Blog post | Desktop | 100 | 100 | 100 | 69 | 0.3 s | 0.000 | 12 ms |

Every page meets LCP and layout shift on both profiles, and the run passes its gates (FE-0033). The LCP
element on the phone: the first tile's picture on the homepage, the category page and search (the one
picture with high priority); the cover picture of the player's start screen on the game page; a paragraph
on the blog post. Blocking
time follows the machine's free CPU: the homepage's three phone runs were 135, 237 and 320 ms here, the
only warning. An earlier run while load tests used the same machine measured the blog post at 3.4 s LCP
(runs 0.9, 2.8 and 3.4 s) and 603 ms blocking time; on a quiet machine the same build gives 0.9 s and
92 ms, so the page itself is not slow. The phone homepage's blocking time and the numbers behind the CDN
are checked again on the production build (P8-FE-01, Blocked row).

**The image, font and third-party audit (P8-FE-03).** No open item.

| Item | Finding |
|---|---|
| Picture sizes | Every picture goes through `GameArt` or `PostImage` (`next/image` with `sizes`, the media host's `w320`/`w640`/`w1280` variants and fixed dimensions). Checked in `tests/third-parties-and-images.spec.ts`: no picture on the key pages is more than twice its drawn size in device pixels (or the smallest variant). |
| Priority | Only the page's largest picture asks for high priority (`priority` gives `loading="eager"` and `fetchPriority="high"`): the first tile of a list page, a blog post's picture. The same spec checks at most one per page. |
| Fonts | Both families self-hosted with `next/font/local` (`apps/web/lib/fonts.ts`), `font-display: swap`, a size-adjusted fallback, and preloaded (the `Link: rel=preload` header of every page). |
| Google Analytics | `features/analytics/components/google-analytics.tsx`: only with a measurement id **and** analytics consent (FE-0031). |
| Sentry (browser) | `features/monitoring`: only with `SENTRY_DSN` **and** analytics consent (FE-0032). |
| Ad providers (AdSense) | `@zappyo/ad-providers`: only when an admin enables the provider, and only with ad consent (flows 25 and 27 in testing.md). `internal_promo` and `test` load nothing from outside. |
| Consent tool | `NONE` and `STUB` load nothing from outside. `COOKIEBOT` loads `uc.js` with `async` from `consent.cookiebot.com`, on every page, only while it is chosen (P8-FE-13, [FE-0036](./decisions/FE-0036-cookiebot-consent-adapter.md)); it asks before anything else in this table. |
| Bot check (Turnstile) | `features/bot-check`: on the pages with a protected form, and on the game page only once the report dialog opens. Loads **before** consent: the accepted exception of [FE-0034](./decisions/FE-0034-enforced-content-security-policy.md), because the form cannot be sent without it. |
| Game domain and external game hosts | Only after Play (`tests/game-page.spec.ts`, `tests/third-parties-and-images.spec.ts`). |
| Anything else | None: before consent and Play the key pages ask only our own origin and the media host (`tests/third-parties-and-images.spec.ts`, every browser project). |
