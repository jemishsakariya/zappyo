# Phase 1 — Foundation · Frontend

| | |
|---|---|
| **Status** | Done |
| **Area** | Frontend |
| **Depends on** | Platform steps of [the Phase 1 overview](../../plans/phase-1-foundation.md) (monorepo, tooling, Docker). Backend Phase 1 for the health and public settings resources. (The navigation resource, `GET /v1/navigation`, is backend Phase 4: see the note under P1-FE-06.) |
| **Last updated** | 2026-12-05 |

## Goal

At the end of this plan the public website exists as a running Next.js app with the Zappyo look: design
tokens taken from the prototype, base UI components, the header / sidebar / footer shell in dark and light,
a typed API client, and proper not-found and error pages. No game features yet.

## Read first

- [../README.md](../README.md)
- [../ui-ux-design-system.md](../ui-ux-design-system.md)
- [../prototype-reference.md](../prototype-reference.md) (section 1, the shell)
- [../folder-structure.md](../folder-structure.md)
- [../conventions.md](../conventions.md)
- [../routing-and-rendering.md](../routing-and-rendering.md)
- [../security.md](../security.md)
- [../../conventions.md](../../conventions.md), [../../api-design.md](../../api-design.md)
- Decisions [FE-0001](../decisions/FE-0001-prototype-is-the-visual-source-of-truth.md),
  [FE-0002](../decisions/FE-0002-design-tokens-as-css-variables.md),
  [FE-0003](../decisions/FE-0003-server-components-by-default.md),
  [FE-0006](../decisions/FE-0006-url-state-instead-of-a-global-store.md)

## In scope / Out of scope

- **In:** `apps/web` skeleton, `packages/ui` tokens and base components, fonts, theme switch, API client
  and service layer, cache tags and the internal revalidation endpoint, route helpers, security headers,
  the layout shell, system pages, frontend test and lint tooling.
- **Out:** the game player (Phase 2); home, lists and the game page (Phase 3); SEO metadata builders,
  sitemaps, CMS pages (Phase 4); ads (Phase 5).

## Steps

### App and tooling

- [x] **P1-FE-01 — Create the `apps/web` skeleton**
  - **Do:** Create the Next.js 16 app (App Router, React 19, strict TypeScript) as `@zappyo/web` on port
    3000. Add `lib/config.ts` that reads and validates environment variables with Zod and fails at start
    with a clear message. Add `/internal/health`. Use the shared TypeScript, ESLint and Prettier config.
  - **Where:** `apps/web/` (`package.json`, `next.config.ts`, `tsconfig.json`, `app/layout.tsx`,
    `app/internal/health/route.ts`, `lib/config.ts`).
  - **Depends on:** platform steps for the monorepo and `packages/config`.
  - **Done when:** the dev server starts on port 3000, the health route answers `200`, and a missing
    required variable stops the app with its name in the message.
  - **Tests:** unit — config accepts a valid environment; config rejects a missing or malformed variable
    and names it. Playwright — `/internal/health` answers `200`.
  - **Built (2026-12-05):** Next.js 16.5.0 / React 19.3.1 (Turbopack). `lib/config.ts` (`server-only`,
    `parseWebConfig` + `getConfig`) reads `WEB_ORIGIN`, `API_INTERNAL_URL`, `REVALIDATE_SECRET` (≥ 32
    characters) and `WEB_ALLOW_INDEXING` (default `false`: every environment but production says
    `noindex`); `instrumentation.ts` reads it at server start, so a bad variable stops the server with its
    name (checked by hand: exit 1, "REVALIDATE_SECRET: must be at least 32 characters"). The `dev`, `build`
    and `start` scripts run `scripts/run-next.mjs`, which loads the root `.env` (never its `NODE_ENV`, never
    over a variable that is already set) and turns Next.js telemetry off. `next.config.ts` forwards `/api/*`
    to the API for development and tests. Tests: unit — valid environment accepted (trailing slashes
    trimmed, noindex by default); each missing or malformed variable refused and named; the secret is never
    repeated. Playwright — `/internal/health` answers `200` with `no-store`.

- [x] **P1-FE-02 — Frontend test and lint tooling**
  - **Do:** Set up Vitest with Testing Library (jsdom) for `apps/web` and the frontend packages. Set up
    Playwright in `apps/web/tests` with the five projects from [../testing.md](../testing.md), axe checks
    and screenshot comparison. Add ESLint rules: import boundaries (no `@zappyo/database` or
    `@zappyo/storage`, features only through `index.ts`), no raw colour values or default palette classes,
    no `dangerouslySetInnerHTML` outside the allowed files, no `console.log`.
  - **Where:** `apps/web/vitest.config.ts`, `apps/web/playwright.config.ts`, `apps/web/tests/`,
    `packages/config` (lint rules).
  - **Depends on:** P1-FE-01.
  - **Done when:** one sample unit test, one component test and one Playwright test run locally and in CI;
    each lint rule fails on a deliberate bad example.
  - **Tests:** the sample tests themselves; a lint fixture file per rule that must produce an error.
  - **Built (2026-12-05):** Vitest (jsdom, `@vitejs/plugin-react`, `server-only` replaced by an empty module,
    `test/setup.ts` cleans up after each test); Playwright in `apps/web/tests` (`*.spec.ts`) with the five
    projects, `@axe-core/playwright` and screenshot settings, starting the real API and a production build
    of the website on port 3100 (`PLAYWRIGHT_CHROMIUM_PATH` points at a local Chromium when the installed
    browsers do not match). Lint: `zappyoEslintConfig({ react: 'next' })` adds React hooks, jsx-a11y, the
    Next.js rules and `zappyo/no-raw-colors` (raw colour values and default palette classes; token files
    and tests are left out); `dangerouslySetInnerHTML` only in `rich-text.tsx`, `json-ld.tsx` and
    `theme-script.tsx`; `@/features/<name>/…` deep imports refused (browser apps); `no-console` already on.
    Tests: `packages/config/eslint/react.test.js` lints a bad example for each rule (and a clean component,
    and the allowed file); sample unit test (config), component test (the placeholder home), Playwright test
    (health). They run locally; CI runs them from P1-PL-08.

### Design system base

- [x] **P1-FE-03 — Design tokens in `packages/ui`**
  - **Do:** Create `@zappyo/ui`. Write `tokens.css` with every colour variable for dark and light exactly
    as in the design system (section 3), the fixed colours, and the accent sets. Write `theme.css` with the
    Tailwind v4 `@theme` mapping for colours, radius scale, shadows and font families. Add
    `category-color.ts` (swatch and tint from a hue). Wire `apps/web/styles/globals.css` to import them.
  - **Where:** `packages/ui/src/tokens/`, `apps/web/styles/globals.css`.
  - **Depends on:** P1-FE-01.
  - **Done when:** classes such as `bg-surf`, `text-mute`, `border-line`, `bg-acc2` work; switching
    `data-theme` on `<html>` changes every colour; no value differs from the design system.
  - **Tests:** unit — `category-color` returns the documented swatch and tint for a hue; a contrast test
    computes the ratio for the documented text/background pairs in both themes and fails under AA; a
    snapshot test compares the token values with the table in the design system.
  - **Built (2026-12-05):** `@zappyo/ui` with `src/tokens/tokens.css` (dark default and light; the four
    alternative accents under `data-accent`; fixed colours), `theme.css` (Tailwind v4 `@theme inline`;
    Tailwind's default colours, radii and shadows removed; `bg-swatch` / `bg-tint` utilities from `--hue`)
    and `category-color.ts`. `apps/web/styles/globals.css` imports Tailwind and both files and scans
    `packages/ui/src`. The test found that the prototype's alternative accents fail AA, so they were
    re-tuned ([FE-0009](../decisions/FE-0009-alternative-accents-re-tuned-for-contrast.md)). Tests: unit —
    swatch and tint for a hue (and hue wrapping); token values compared with the design system's table
    (read from the markdown); AA for 11 text pairs and white on `--accFill` in both themes, the NEW badge,
    every alternative accent; the FE-0008 ratios reproduced. Checked in the built CSS: `bg-bg` maps to the
    token, the light block exists, no default palette class exists.

- [x] **P1-FE-04 — Fonts and global styles**
  - **Do:** Self-host Bricolage Grotesque (variable, 400–800) and JetBrains Mono (400, 500) with
    `next/font`, with `swap` and size-adjusted fallbacks. Add base rules: body colours, font smoothing,
    `box-sizing`, link colour and hover underline, scrollbar style, the `:focus-visible` ring, and
    reduced-motion handling. Define the type-scale utilities.
  - **Where:** `apps/web/app/layout.tsx`, `apps/web/styles/globals.css`, `packages/ui/src/tokens/theme.css`.
  - **Depends on:** P1-FE-03.
  - **Done when:** text renders in the right fonts with no request to a third-party font host; the focus
    ring is visible on every focusable element; with reduced motion on, no transition runs.
  - **Tests:** Playwright — no network request to `fonts.googleapis.com` or `fonts.gstatic.com`; computed
    font family on `body` and on a mono label; focus ring visible on Tab; transitions disabled under
    reduced motion.
  - **Built (2026-12-05):** `apps/web/lib/fonts.ts` loads both fonts with `next/font/local` from the
    `@fontsource-variable` packages (Latin, variable weight; `swap`; next/font adds Arial-based fallback faces
    with `size-adjust` and ascent/descent overrides). Using local files instead of `next/font/google` means
    the build downloads nothing either. `layout.tsx` puts `--font-bricolage` and `--font-jetbrains` on
    `<html>`. `globals.css` adds the base layer: body colours, font, 15px size, smoothing, the 0.2s
    background transition, `text-wrap: pretty` on paragraphs, plain links (`a:not([class])`) in the accent
    with an underline on hover, the scrollbar colours, the `:focus-visible` ring, and a reduced-motion block
    that turns off every transition and animation (`box-sizing` comes from Tailwind's preflight).
    `theme.css` replaces Tailwind's text sizes with the type scale (`text-display-list` … `text-badge`, plus
    `text-badge-lg` for the 11px badge on large tiles) and adds the `label-mono` and `label-mono-xs`
    utilities. The home placeholder now uses `text-display-list` and `label-mono`. Tests: Playwright
    (`tests/global-styles.spec.ts`, Desktop and Phone Chromium) — every request of the page is same-origin
    and none goes to the Google font hosts, a `.woff2` is requested; the computed family of `body` is
    Bricolage and of `.label-mono` is JetBrains Mono, and both faces are loaded; Tab reaches a link that shows
    a solid 2px ring, offset 2px, in the accent colour (skipped on phones); body transition is 0.2s
    normally and 0s under reduced motion. Checked in the built CSS: the two `.woff2` files are in
    `.next/static/media` and the fallback faces carry `size-adjust`.

- [x] **P1-FE-05 — Base components and the component gallery**
  - **Do:** Add shadcn/ui to `packages/ui` and restyle with our tokens. Build the generic components from
    the design system: `Button` (solid, soft, accent, warm; all sizes), `IconButton`, `Input`, `Textarea`,
    `Select`, `Chip`, `TagPill`, `Badge` (NEW, HOT, TOP), `Skeleton`, `EmptyState`, `ErrorState`, `Toast`,
    `Dialog`, `Breadcrumb`, `Pagination`, `SortSwitch`, `FaqItem`, `KeyCap`, plus the `cn` helper. Add a
    development-only gallery page that shows each one in every state.
  - **Where:** `packages/ui/src/components/`, `apps/web/app/internal/gallery/page.tsx` (not built in
    production).
  - **Depends on:** P1-FE-03, P1-FE-04.
  - **Done when:** every listed component matches its measurements in the design system in both themes and
    is visible in the gallery.
  - **Tests:** component — each variant renders; `Pagination` and `SortSwitch` render real links with the
    given `href`s and mark the current one; `FaqItem` opens and closes with the keyboard; `Dialog` traps
    focus and closes on Esc; `Toast` is announced politely. Playwright — gallery screenshots in dark and
    light at desktop and phone widths; axe passes on the gallery.
  - **Plan change (2026-12-05):** "not built in production" became "answers 404 unless
    `WEB_ENABLE_GALLERY=true`": the browser tests run against a production build and must reach the page,
    and Next.js has no simple way to leave one route out of a build. Production never sets the variable.
  - **Built (2026-12-05):** in `packages/ui/src/components/`: `Button` (4 looks × 7 sizes, `asChild` for
    links), `IconButton` (`aria-label` required by its type), `Badge`, `Chip`, `TagPill` (surface, page,
    category), `Input`, `Textarea`, `Select` (native), `Field` (label, hint, error with ids), `Skeleton`,
    `EmptyState` and `ErrorState` (one `StateBlock`), `Toast` (`ToastProvider` + `useToast`, own polite live
    region, 4 s), `Dialog` (Radix), `Breadcrumb`, `Pagination` (+ the pure `paginationItems`), `SortSwitch`,
    `FaqItem` (native `<details>`), `KeyCap`; `cn` in `src/lib/cn.ts`. Navigation pieces take a
    `linkComponent` so the website passes `next/link`. Two design additions: the `--danger` token
    ([FE-0010](../decisions/FE-0010-danger-colour-for-errors.md)) and always-underlined text links
    ([FE-0011](../decisions/FE-0011-text-links-are-always-underlined.md), found by the axe test). The
    gallery is `apps/web/app/internal/gallery/` (server page + one client island), `noindex`. New Turborepo
    task `test:e2e` builds the packages first. Tests: component (Vitest, jsdom) — every Button look and size,
    `asChild`, IconButton, each Badge, Chip dot, TagPill kinds, Field error/hint wiring, Textarea and Select
    are native, Skeleton hidden and motion-safe, EmptyState, ErrorState is an alert and retries, KeyCap;
    `Pagination` and `SortSwitch` real `href`s and the current item marked, Previous/Next `rel`, custom link
    component and label; `Breadcrumb`; `Dialog` moves focus in, keeps it there through Tab and Shift+Tab,
    closes on Esc and returns focus; `Toast` region `aria-live="polite"`, text appears and leaves after
    4 s; `paginationItems` rules; `cn` with the type scale; token tests now include `--danger`; the gallery
    answers 404 when the flag is off. Playwright (Desktop and Phone Chromium) — full-page gallery
    screenshots in dark and light (baselines in `tests/__screenshots__`, checked by eye), axe with no
    violations in both themes, `noindex`, and the FAQ item opening with Enter and closing with Space (jsdom
    has no keyboard activation for `<summary>`, so that part of the component test runs here).

### Data layer

- [x] **P1-FE-06 — API client and service layer**
  - **Plan change (2026-12-05):** the backend serves navigation menus only from Phase 4
    (`GET /v1/navigation`, P4-FE-11 makes the menus dynamic). So this step adds the `settings` service only.
    Until Phase 4 the shell (P1-FE-11) draws its main nav and footer from one fixed list in
    `features/navigation/lib/default-navigation.ts` built with `lib/routes.ts`, in the same shape the
    navigation resource will have; the category list appears with the categories resource (Phase 3).
  - **Do:** Write `services/api-client.ts`: the only place that calls `fetch`. It picks the base URL
    (private network on the server, `/api` in the browser), validates responses with the shared Zod
    schemas, maps the API error format to typed errors with `code` and `requestId`, adds `X-CSRF-Token`
    and `Idempotency-Key` where needed, and accepts cache tags. Add the first services: `settings` and
    `navigation`.
  - **Where:** `apps/web/services/`.
  - **Depends on:** P1-FE-01; backend public settings and navigation resources; `@zappyo/validation`.
  - **Done when:** a server component and a client component can both load public settings through the
    service with full types, and an API error surfaces as a typed error.
  - **Tests:** unit — success parses data; a response that fails the schema throws a contract error;
    `404`, `401`, `429`, `500` map to the right error types and keep the request id; the browser base URL
    is `/api` and the server base URL is the internal one; CSRF header is added only on state-changing
    methods.
  - **Built (2026-12-05):** `services/api-client.ts` (`apiRequest(path, { schema, method, query, body,
    cache, csrfToken, idempotencyKey })`; pure `buildRequest` and `buildApiUrl`; 10 s timeout on the
    server), `services/api-errors.ts` (`ApiError` with `status`, `code`, `requestId`, `details`,
    `retryAfterSeconds`; one class per status: 400, 401, 403, 404, 409, 429, 503, other 5xx; plus
    `ApiContractError` and `ApiNetworkError`) and `services/settings.service.ts` (`getPublicSettings`, tag
    `settings`, 1 h). The base URL comes from `#api-base-url` (package.json `imports`): the `react-server`
    condition gives server components `api-base-url.server.ts` (config, server-only); client components
    get `api-base-url.ts` (`/api`, and an error if called during server rendering). A first try with a
    dynamic import of the config failed the build ("importing a module that depends on server-only"), which
    is why the split is at the bundler. The home placeholder now shows the site name from the settings
    (server component); the gallery has a "Load settings in the browser" button (client component). The
    CSRF token is passed by the caller; the session hook that holds it arrives with player accounts.
    Tests: unit — success parses; schema mismatch throws `ApiContractError` with the path, request id and
    issue paths; 404, 401, 429, 500 and 503 map to their classes and keep `code`, `requestId` and
    `Retry-After`; a non-JSON 502 keeps the header request id; a failed connection is `ApiNetworkError`;
    browser base URL `/api`, server base URL from the config, the browser file refuses to run on the server;
    CSRF and idempotency headers only on POST, PUT, PATCH, DELETE; the server `GET` with a policy uses
    `force-cache` and the tags, without one `no-store`, the browser never sends Next.js cache options;
    `getPublicSettings` types the result and surfaces a 503 as `ApiUnavailableError`; the home page renders
    the site name. Playwright — the gallery's client component loads the settings through `/api/v1/settings`.
    Checked in the build output: no browser chunk mentions the config, the internal URL or the secret.

- [x] **P1-FE-07 — Caching approach, cache tags and the revalidation endpoint**
  - **Do:** Choose the Next.js 16 caching API for "static with on-demand refresh" and record it in
    [../routing-and-rendering.md](../routing-and-rendering.md) (and a decision record if the choice has
    trade-offs). Write `lib/cache-tags.ts` with a function per tag from the routing doc. Build
    `/internal/revalidate`: checks the shared secret in constant time, accepts only known tags, refreshes
    them.
  - **Where:** `apps/web/lib/cache-tags.ts`, `apps/web/app/internal/revalidate/route.ts`.
  - **Depends on:** P1-FE-06.
  - **Done when:** a cached page shows new settings right after the endpoint is called with the `settings`
    tag, and not before.
  - **Tests:** unit — each tag helper returns the documented string. Playwright/integration — wrong or
    missing secret gets `401`; unknown tag gets `400`; a valid call refreshes a cached page.
  - **Built (2026-12-05):** the choice is
    [FE-0012](../decisions/FE-0012-dynamic-pages-over-a-tagged-data-cache.md): pages render per request
    (`await connection()` in the root layout), API data is kept in the tagged data cache, and the endpoint
    calls `revalidateTag(tag, { expire: 0 })`. `lib/cache-tags.ts` (`cacheTags.*`, `isKnownCacheTag`,
    `CACHE_LIFETIME_SECONDS`), `lib/revalidate.ts` (constant-time secret check on SHA-256 digests, body
    schema, unknown tags refused before anything is refreshed, duplicates removed) and
    `app/internal/revalidate/route.ts`. The contract (`X-Revalidate-Secret`, `RevalidateRequestSchema`,
    `RevalidateResponseSchema`) is in `@zappyo/validation` for the worker too. The Playwright config now
    reads the root `.env` (without `NODE_ENV`), and `tests/support/backend-state.ts` changes the stored site
    name with `pg` and drops the API's Redis copy, as an admin save would. Tests: unit — every tag helper,
    every built tag is known, malformed and unknown tags refused; the request schema; `secretsMatch`;
    the handler refreshes known tags once, answers 401 (missing or wrong secret) and 400 (unknown tag, bad
    JSON, no tags, empty list) without refreshing. Playwright — 401 without or with a wrong secret, 400
    with `unknownTags`, 405 for GET; and the cache test (Desktop Chromium only, it changes shared data):
    after the stored site name changes the page still shows the old name, the endpoint answers
    `{ refreshed: ['settings'] }`, and the next load shows the new name; the original is restored. Checked
    in the build output: every route is dynamic and the build calls no API.

- [x] **P1-FE-08 — Route helpers**
  - **Do:** Write `lib/routes.ts`: one function per public URL in the routing doc, the reserved slug list,
    and a helper that adds `page` and `sort` correctly (never `?page=1`).
  - **Where:** `apps/web/lib/routes.ts`.
  - **Depends on:** P1-FE-01.
  - **Done when:** no component needs to write a URL string by hand.
  - **Tests:** unit — every helper returns the documented path; page 1 and the default sort add no query;
    slugs are encoded.
  - **Built (2026-12-05):** `lib/routes.ts`: `routes.*` for every URL in the route tables (catalog,
    personal, content, system), `withListQuery` (adds `sort` then `page`, leaves out page 1 and the list's
    default sort, refuses a page that is not a whole number from 1), `GAME_SORTS` and `DEFAULT_GAME_SORT`,
    `RESERVED_SLUGS` (the 20 words of the routing doc) and `isReservedSlug`. The gallery now builds all its
    links with it. Tests: unit — 27 helpers return their documented path; page 1 and the default sort add
    nothing, other pages and sorts are added; a list's own default sort; bad page numbers refused; slugs,
    non-ASCII slugs and search text encoded, blank search text dropped; the reserved list and its
    case-insensitive check.

### Shell

- [x] **P1-FE-09 — Theme switch**
  - **Do:** Add the tiny inline script that sets `data-theme` before first paint from the saved choice or
    the site default. Build `ThemeToggle`. Save the choice in `localStorage` (`zappyo:` prefix, validated).
  - **Where:** `apps/web/features/theme/`.
  - **Depends on:** P1-FE-03, P1-FE-06 (default theme from settings).
  - **Done when:** the toggle switches the theme at once, the choice survives a reload, and there is no
    flash of the wrong theme.
  - **Tests:** unit — storage read ignores bad values. Playwright — toggle changes `data-theme`; the choice
    survives reload; first paint already has the saved theme (screenshot at first frame); works with
    JavaScript-disabled fallback to the site default.
  - **Built (2026-12-05):** `features/theme/`: `lib/theme-storage.ts` (key `zappyo:theme:v1`, reads checked
    with `ThemeSchema`, storage errors swallowed), `lib/load-default-theme.ts` (settings default; the
    built-in default if the API cannot answer, so the theme never breaks a page), `ThemeScript` (one
    import-free line in `<head>`; takes the CSP nonce in P1-FE-10) and `ThemeToggle` (client island;
    `useSyncExternalStore` over `data-theme`, so the server renders a neutral "Switch theme" label and the
    browser the real one). The root layout renders `<html data-theme={default}>` with
    `suppressHydrationWarning`. The toggle sits in the gallery until the header exists (P1-FE-11).
    Tests: unit — the saved theme is read; nothing saved, an unknown value and a JSON string are ignored;
    blocked storage never throws; the key; the opposite theme; the script reads the toggle's key, accepts
    only the two themes and carries a nonce. Component — the toggle switches `data-theme` at once, saves the
    choice and updates its label both ways. Playwright (Desktop and Phone Chromium) — the toggle changes
    `data-theme`, the choice survives a reload; with every Next.js script held back, the saved theme is
    already on `<html>` and the body already has that theme's background (instead of a first-frame
    screenshot, which cannot be timed reliably); with JavaScript off the page has the site default.

- [x] **P1-FE-10 — Security headers and Content Security Policy**
  - **Do:** Add the headers from [../security.md](../security.md): CSP (report-only in this phase),
    `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`. Decide how the CSP for
    inline scripts (theme script, later JSON-LD) works with static caching — nonce or hash — and record it
    in the security doc. Make `lib/config.ts` server-only so importing it in client code fails the build.
  - **Where:** `apps/web/middleware.ts` or `next.config.ts` headers, `apps/web/lib/`.
  - **Depends on:** P1-FE-09.
  - **Done when:** every HTML response carries the headers; the theme script runs under the policy with no
    violation reported.
  - **Tests:** Playwright — headers present with the expected directives; no CSP violation in the console
    on the shell; framing the site from another origin is refused.
  - **Built (2026-12-05):** `lib/security-headers.ts` builds the policy (`buildContentSecurityPolicy`),
    makes the nonce (128 random bits) and lists the fixed headers. `proxy.ts` sends the policy as
    `Content-Security-Policy-Report-Only` on every page request (not `/api/`, built files, images or
    prefetches) and on the request headers, where Next.js picks the nonce up for its own scripts; the root
    layout reads `x-nonce` for `ThemeScript`. `next.config.ts` sends `nosniff`, `Referrer-Policy`,
    `Permissions-Policy`, `X-Frame-Options: DENY` (what refuses framing while `frame-ancestors` only
    reports) and `Origin-Agent-Cluster` on every response. Nonce over hashes, `style-src-attr`, the
    development relaxations and the Permissions-Policy list are recorded in [../security.md](../security.md)
    section 3. Found by the tests: Zod probes for `eval` in the browser, so `instrumentation-client.ts`
    turns on its `jitless` mode; `upgrade-insecure-requests` is ignored in a report-only policy, so it is
    added only when the policy enforces. `lib/config.ts` was already server-only (P1-FE-02); the config now
    also reads `STORAGE_MEDIA_PUBLIC_BASE_URL` for `img-src`. `frame-src` is `'none'` until P2-FE-04.
    Tests: unit — the exact production policy; never `'unsafe-inline'`, `'unsafe-eval'` or
    `'strict-dynamic'` for scripts in production; development relaxations; report-only leaves out
    `upgrade-insecure-requests`; `frame-src` lists exactly the given origins; nonce format and uniqueness;
    the fixed headers, and no game feature in the Permissions-Policy; config reads the media origin.
    Playwright (Desktop and Phone Chromium) — home, gallery and a 404 carry every header and directive;
    each response has a new nonce and every inline script carries it; home and gallery (theme script
    applying a saved theme, theme toggle) report no CSP violation and no policy warning; a page on another
    origin that frames the site gets the browser's error page. Checked by hand: `next dev` reports no
    violation either; `/api` responses keep the API's own headers.
  - **Fix (2026-12-05):** opening a Radix dialog added a scroll-lock `<style>` element without the nonce
    (found while preparing P1-FE-11). `StyleNonce` in `@zappyo/ui` hands the nonce to `get-nonce`, which
    Radix reads; the root layout renders it. Tests: unit — `StyleNonce` renders nothing and sets the nonce.
    Playwright — the no-violation test now also opens and closes the gallery dialog.

- [x] **P1-FE-11 — Layout shell: header, sidebar, footer**
  - **Do:** Build `SiteHeader` (sidebar toggle, logo from settings, search form placeholder that submits to
    `/search`, favorites button placeholder with reserved width, theme toggle, login button hidden unless
    registration is on), `Sidebar` (main nav and category list from the navigation resource; open 232px /
    rail 64px; saved state applied before paint; drawer below 640px with focus trap; background reaching
    full page height), `SiteFooter` (columns from the navigation resource), the skip link, and the toast
    region.
  - **Where:** `apps/web/features/navigation/`, `apps/web/app/layout.tsx`.
  - **Depends on:** P1-FE-05, P1-FE-06, P1-FE-08, P1-FE-09.
  - **Done when:** the shell matches the prototype screenshots in dark, looks right in light, works with
    the keyboard, and shows the brand **Zappyo** from settings.
  - **Tests:** component — nav items render links from data and mark the active item; the toggle updates
    `aria-expanded`. Playwright — shell on desktop and phone; collapse is remembered after reload; the
    drawer opens, traps focus and closes with Esc; the sidebar background reaches the bottom of a long
    page; skip link works; axe passes in both themes; screenshots of the shell.
  - **Built (2026-12-05):** `features/navigation/`: `SiteShell` (skip link, header, the row with the
    sidebar and the page, `<main id="main">`, footer) rendered by the root layout inside `ToastProvider`;
    `SiteHeader` with `SidebarToggle`, `Logo` (settings logo, else trimmed work copies of the owner's files
    in `public/brand/`; the icon below 640px), `SearchBox` (a real GET form to `/search`, Clear button,
    ring on the pill), `FavoritesButton` (count slot reserved and empty until P3-FE-10), `ThemeToggle`
    and `LoginButton` (not rendered: the registration setting arrives with player accounts, P3-FE-15);
    `Sidebar` (232px / 64px rail by width or the saved choice on `<html data-sidebar>`, set before paint by
    `SidebarScript`; sticky inner box, background stretched with the page; labels hidden in the rail by a
    container query and kept as link names and `title` tooltips) with `SidebarNav` (`aria-current` from
    the path) and, below 640px, `SidebarDrawer`; `SiteFooter` (logo, tagline, columns). Menus come from
    `DEFAULT_NAVIGATION` (prototype links, without "Collections" and "Cookie settings", which wait for
    their features; "All games" instead). The category group waits for categories (P3-FE-06). Also:
    `Drawer` and `NAV_ICONS` in `packages/ui`; design-named Tailwind breakpoints `tablet:`/`desktop:`/
    `wide:` replace the defaults; `sidebar-script.tsx` joins the files allowed to use
    `dangerouslySetInnerHTML`. The gallery lost its own toggle and toast provider (the shell has both).
    Compared by eye with the prototype home screenshot: same header, sidebar and footer layout; the logo
    image is narrower than the prototype's mark and wordmark, and the favorites count is empty for now.
    Tests: unit — active link rule; default menus built with route helpers and allowed icons; sidebar
    storage (key, read back, unknown values, blocked storage); the sidebar script; brand from settings
    and its fallback; `isNavIconName`. Component — `SidebarNav` renders the data's links in order and marks
    only the current page; `SidebarToggle` switches open/rail, saves it and updates `aria-expanded` on a
    desktop, starts as the rail on a tablet unless "open" is saved, opens the drawer on a phone without
    saving, and a followed link closes the drawer; `SearchBox` form, Clear; `Drawer` traps focus, closes
    on Esc and with its button, returns focus. Playwright (Desktop and Phone Chromium) — header (brand
    from the settings, search, favorites, theme, no "Log in"), menus and footer; search goes to
    `/search?q=`; the rail is remembered after a reload with every Next.js script held back; the sidebar
    reaches the bottom of the long gallery page; a tablet starts with the rail; the phone drawer opens,
    keeps focus inside over eight Tabs, closes with Esc and returns focus, and closes when a link is
    followed; the skip link is the first Tab stop and focuses `<main>`; axe in both themes; screenshots in
    both themes (gallery screenshots updated on purpose: it now sits in the shell).

- [x] **P1-FE-12 — System pages and a placeholder home**
  - **Do:** Build `not-found.tsx` (real 404 status, search box, link home, `noindex`), `error.tsx` with
    "Try again", `global-error.tsx`, and a route-level `loading.tsx` pattern with skeletons. Add a
    placeholder home page that shows the shell and a short "coming soon" block, set to `noindex`.
  - **Where:** `apps/web/app/`.
  - **Depends on:** P1-FE-11.
  - **Done when:** an unknown URL returns 404 with the branded page; a thrown error shows the error page
    without a stack trace; non-production environments send `noindex`.
  - **Tests:** Playwright — unknown URL gives status 404 and the page; a forced error shows the error page
    and "Try again" recovers; no stack trace text in the HTML; `noindex` present outside production.
  - **Plan change (2026-12-05):** no route-level `loading.tsx`. Its fallback starts the response with
    status 200, so a page under it that calls `notFound()` could no longer answer 404. The pattern instead:
    decide "not found" first, then `<Suspense>` with a same-size skeleton around slow blocks (`GridSkeleton`,
    [FE-0013](../decisions/FE-0013-real-404-before-streaming.md)).
  - **Built (2026-12-05):** `app/not-found.tsx` (inside the shell: "We couldn't find that page", link home,
    a second search box named "Find a game"; Phase 3 adds popular games), `app/error.tsx` ("Something went
    wrong", no details, "Try again" calls Next.js `retry`), `app/global-error.tsx` (own `<html>`, styles and
    fonts, dark theme, no data), `components/page-skeleton.tsx` (`GridSkeleton`), and the placeholder home
    (coming-soon block with the site name and tagline from the settings). The root layout's
    `generateMetadata` gives the title (site name, with a `%s | {siteName}` template) and robots;
    `lib/robots.ts` (`robotsFor`) makes every page `noindex, nofollow` outside production even when the
    page sets its own rule; home and 404 are `noindex` everywhere. State blocks gained `titleLevel` (an `h1`
    when the block is the page). For the tests, `/internal/gallery/error-check` fails while a cookie is set
    (gallery-gated, never in production). The gallery lost `force-dynamic`, which FE-0012 forbids.
    Tests: unit — `robotsFor` in and outside production; component — the error page hides the error text
    and "Try again" retries; `GridSkeleton` is a named busy region with the asked number of tiles; the home
    placeholder has one `h1`; state blocks' heading level; the search box landmark name. Playwright —
    unknown URL: status 404, the page inside the shell, search box, link home, robots `noindex`, axe clean;
    a failing page: status 500, the error page inside the shell, no error text, no stack lines, no
    `node_modules` paths in the HTML, and "Try again" recovers once the failure stops; home has the site
    name as title and `noindex, nofollow` outside production.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Config validation, category colours, token values and contrast, API client mapping, cache tags, route helpers, theme storage | Vitest |
| Component | Every base component and its states; nav items; toggles | Vitest + Testing Library |
| End-to-end | Shell on desktop and phone, theme, sidebar memory, drawer, 404, error page, headers, revalidation endpoint, no third-party fonts | Playwright |
| Accessibility | axe on the gallery and the shell in both themes; keyboard pass on the shell | Playwright + manual |
| Visual | Gallery and shell screenshots, dark and light | Playwright |
| Manual checks | Compare the shell with the prototype screenshots side by side | — |

## Definition of done

- [x] All steps ticked.
- [x] All tests listed above pass in CI (2026-12-05): unit and component tests in the checks job, the
  Playwright flows on Desktop and Phone Chromium in the website job (P1-PL-08). The other browser and phone
  projects run nightly and before release (section 4 of [../testing.md](../testing.md), P8-PL-11).
- [x] Lint and type-check pass.
- [x] The shell looks like the prototype in dark and is correct in light. Checked side by side at 1440×900
  on 2026-12-05 (P1-PL-11) against `prototype/screenshots/home.png`: same header order (menu, logo,
  search, favorites), the 232px sidebar with the same five main links and active style, and the footer
  columns. Expected differences: the owner's logo and the purple brand colours (FE-0008); a theme toggle
  where the prototype has "Log in" (registration is off); no category list yet (no categories until
  Phase 2); the search box sits a little further left because the logo is narrower. Light theme checked
  the same way.
- [x] kyp docs updated (see below), each with the step that changed it, and the status lines at the phase
  review (P1-PL-11).

## Docs to update when this plan is finished

- [../routing-and-rendering.md](../routing-and-rendering.md) — the chosen caching API and the system routes.
- [../security.md](../security.md) — nonce or hash decision for the CSP.
- [../ui-ux-design-system.md](../ui-ux-design-system.md) — any value that had to change.
- [../folder-structure.md](../folder-structure.md) — the folders that now exist.
- [../../getting-started.md](../../getting-started.md) — how to run the website and its tests.
- [../../tech-stack.md](../../tech-stack.md) — pinned versions.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| — | — | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Definition of done complete: the tests pass in CI (P1-PL-08), the shell was compared with the prototype, the docs are current. **Phase 1 website is done.** |
| 2026-12-05 | P1-FE-12 done: 404, error and global error pages, placeholder home, noindex outside production. Plan change: no route-level `loading.tsx` (FE-0013). All frontend steps are done; the definition of done waits for CI (P1-PL-08) and the phase review (P1-PL-11). |
| 2026-12-05 | P1-FE-11 done: the site shell with the fixed default menus. Sidebar categories move to P3-FE-06; "Log in" waits for the registration setting (P3-FE-15). |
| 2026-12-05 | P1-FE-10 fix: Radix dialog `<style>` elements carry the nonce (`StyleNonce`, `get-nonce`). |
| 2026-12-05 | P1-FE-10 done: security headers and a report-only, nonce-based CSP sent from `proxy.ts`. The website now reads `STORAGE_MEDIA_PUBLIC_BASE_URL` for `img-src`; Zod runs without `eval` in the browser. |
| 2026-12-05 | P1-FE-09 done: theme script, toggle and saved choice. |
| 2026-12-05 | P1-FE-08 done: route helpers and the reserved slug list. |
| 2026-12-05 | P1-FE-06 and P1-FE-07 done: API client, typed errors, settings service, cache tags and `/internal/revalidate`. Caching choice recorded in FE-0012 (per-request pages over the tagged data cache). |
| 2026-12-05 | P1-FE-05 done: base components and the gallery; FE-0010 (`--danger`) and FE-0011 (text links underlined). Plan change: the gallery is switched by `WEB_ENABLE_GALLERY` instead of left out of the build. |
| 2026-12-05 | P1-FE-04 done: self-hosted fonts from npm with `next/font/local`, base rules, type-scale utilities. |
| 2026-12-05 | P1-FE-03 done: tokens in `packages/ui`; decision FE-0009 re-tunes the alternative accents for contrast. |
| 2026-12-05 | P1-FE-01 and P1-FE-02 done. Plan change: no navigation resource before backend Phase 4, so the shell uses one fixed default navigation until then (note under P1-FE-06). |
| 2026-12-05 | Theme colours now follow the logo (FE-0008): the token step writes the new values, including `--accFill`, and its contrast tests cover the pairs listed in FE-0008. |
