# Frontend Security

Security rules for the public website and the frontend packages. The project-wide threat model and server
protections are in [../security.md](../security.md); this file covers what the frontend itself must do.

> **Status:** the rules apply from the first line of code. Built in Phase 1: the security headers and the
> CSP builder with a per-request nonce (`apps/web/lib/security-headers.ts`, `proxy.ts`), enforced since
> P8-FE-07 (section 3, [FE-0034](./decisions/FE-0034-enforced-content-security-policy.md)). Built in Phase 2: the frame builder (`packages/game-adapters/src/frame/`,
> P2-FE-04), the host message validator (`src/messaging/`, P2-FE-05) and `frame-src` for the game domain and
> the trusted external domains (P2-FE-08). Phase 8 enforced the policy, added the client bundle scan and ran
> the section 8 tests of [testing.md](./testing.md) (P8-FE-07); what is left is the enforced policy with
> zero violations on the production-like environment. Checked against the code in P8-FE-10 (2026-12-17).

## 1. What we protect against

| Threat | Where it could come from |
|---|---|
| A malicious or buggy **game** trying to read visitor data, steal a session, redirect the visitor, or attack other games | Uploaded and external games |
| **Script injection (XSS)** through content | CMS pages, blog posts, game descriptions, developer submissions, search text |
| **Forged requests (CSRF)** | Other websites making the visitor's browser call our API |
| **Leaked secrets** | Server values ending up in the browser bundle |
| **Malicious third-party scripts** | Ad and analytics providers, or anything injected through settings |
| **Clickjacking** | Another site framing ours |
| **Data left on shared devices** | `localStorage` contents |

## 2. Games are untrusted

This is the most important rule. Full design: [game-player.md](./game-player.md).

- A game is **never** served from the website's own origin. It runs on its own host under the game domain
  (`{gameKey}.zappyo.games`), one host per game ([decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md), [decision 0039](../decisions/0039-game-hosts-one-label-under-zappyo-games.md)).
- The iframe always has a `sandbox` attribute. `allow-top-navigation`, `allow-modals`, `allow-downloads`
  and `allow-popups-to-escape-sandbox` are never given.
- `allow-same-origin` is given only because the game's origin is never the website's origin, so the game
  cannot reach into the page or remove its own sandbox. If the game domain is not configured, the player
  refuses to load anything. It never falls back to a URL on the website's own host.
- Game hosts are the same *site* as the website, so `SameSite` does not stop a game from sending requests to
  our hosts with the visitor's cookie attached. The API refuses them with the exact `Origin` check and the
  CSRF token. The website never sets `document.domain`, never sets a cookie with a `Domain` attribute, and
  sends `Origin-Agent-Cluster: ?1`.
- The final lists, from one tested function (`frame-builder.ts`, kyp/frontend/game-player.md section 6):
  - `sandbox`, always: `allow-scripts allow-same-origin allow-pointer-lock`; `allow-orientation-lock` when
    the game sets an orientation; `allow-popups` and `allow-forms` only when the game's `sandboxFlags`
    (runtime config, admin-chosen from that allowlist) include them. Nothing else, ever.
  - `allow`: `fullscreen` when the game allows it, `gamepad`, `autoplay`, the features of each permission
    the game has (motion sensors, microphone, camera, clipboard write), and `cross-origin-isolated`.
- The game page of a game with cross-origin isolation on is itself isolated: `proxy.ts` sends it
  `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, no other page
  gets them, the page has no ads, and arriving on it or leaving it is a full page load
  ([FE-0035](./decisions/FE-0035-cross-origin-isolated-game-pages.md)). The request header
  `x-zappyo-page-isolation` that tells the page render is set only by the proxy; a visitor's own copy is
  removed.
- The builder refuses a game URL on the framing page's own host (`same-host-as-site`), and an external URL
  that is not `https` on the default port or that carries a user name or password.
- The website builds the game URL only from the game key, build id and entry point returned by the API.
  It never takes a game URL from the query string, from user input or from a message.
- External iframe games load only from URLs saved by an admin and checked by the backend.
- The website never puts visitor data in the game URL.

### `postMessage`

Every incoming message goes through one validator. It is dropped unless:

1. `event.origin` is exactly the expected game origin. No wildcard, no "ends with" check, no `startsWith`.
2. `event.source` is our iframe's window.
3. The message is at most 32 KiB and passes the Zod envelope schema (with the protocol version) and the
   schema for its type.
4. The session id matches the current play session.
5. The rate limit for that type is not exceeded (checked before the capability, so a game cannot draw
   unlimited refusals).
6. The game has the capability for that message type; a request without it is answered with a refusal at
   once, so the SDK is never left waiting.
7. A request id is not already open, and the game has at most 8 requests open.

The full list, with the drop reasons, is in [game-player.md](./game-player.md) section 10.

Outgoing messages always name the exact target origin. **Never `postMessage(…, '*')`** from the host.

The host never sends: cookies, tokens, user ids, emails, API details. Data that comes from a game (a score,
saved progress, an error message) is treated as untrusted input: validated, size-limited, never rendered as
HTML, never used to build a URL.

## 3. Content Security Policy for the site

The website sends a strict CSP header on every HTML response. The policy is built in one tested function,
`buildContentSecurityPolicy` in `apps/web/lib/security-headers.ts`, and sent by `apps/web/proxy.ts` (the
Next.js request proxy, called "middleware" before Next.js 16).

| Directive | Policy |
|---|---|
| `default-src` | `'self'` |
| `script-src` | `'self'` plus a per-request nonce. No `'unsafe-inline'`, no `'strict-dynamic'`; `'unsafe-eval'` in development only (React rebuilds server error stacks with it). Provider hosts (ads, consent, analytics) are added **only** when that provider is enabled, from the adapter's own fixed list. The bot check's `https://challenges.cloudflare.com` on every page (form sources, below). |
| `style-src` | `'self'` plus the nonce. In development `'self' 'unsafe-inline'` instead, because the Next.js dev tools inject `<style>` elements without a nonce. |
| `style-src-attr` | `'unsafe-inline'`: React renders props such as a category hue as `style="…"`, an attribute cannot carry a nonce, and a style attribute cannot run code. `<style>` elements stay under `style-src`. |
| `img-src` | `'self'`, `data:` for tiny inline images, the media host (the origin of `STORAGE_MEDIA_PUBLIC_BASE_URL`), and enabled ad provider hosts. |
| `font-src` | `'self'` (fonts are self-hosted). |
| `connect-src` | `'self'` (the API is same-origin under `/api`), plus enabled provider hosts, plus the storage upload origin on every page (form sources, below), plus Sentry's ingest origin only while `SENTRY_DSN` is set (FE-0032). |
| `frame-src` | The game domain (`https://*.<GAME_DOMAIN>`), allowed external game hosts, and enabled ad provider hosts. Nothing else can be framed. Built: the game domain, `{GAME_DOMAIN_PROTOCOL}://*.{GAME_DOMAIN}` (P2-FE-04), each trusted external domain as `https://{domain} https://*.{domain}` (P2-FE-08, [FE-0016](./decisions/FE-0016-external-frame-hosts-from-public-settings.md)), and the enabled providers' hosts (P5-FE-13, below), and the bot check's frame on every page (form sources, below). |
| `frame-ancestors` | `'none'` — nobody may frame our site. |
| `base-uri` | `'self'` |
| `form-action` | `'self'` |
| `object-src` | `'none'` |
| `upgrade-insecure-requests` | On when the website's own address (`WEB_ORIGIN`) is HTTPS (`servedOverHttps` in the builder, P8-FE-07). Left out on a plain-HTTP local or CI run, where it would send every script to `https://localhost`, and in a report-only policy, where browsers ignore it. |
| `report-uri`, `report-to` | `report-uri {WEB_ORIGIN}/api/v1/security/csp-reports` and `report-to csp`, with the header `Reporting-Endpoints: csp="{WEB_ORIGIN}/api/v1/security/csp-reports"` on the same answers (pages and the maintenance page). The API keeps only the directive, the blocked host and the page path ([FE-0032](./decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md), [BE-0041](../backend/decisions/BE-0041-operations-health-check-and-csp-reports.md)). Built (P8-FE-07, collecting). |

Other headers, the same on every response, set from `next.config.ts` (`STATIC_SECURITY_HEADERS`):

| Header | Value | Why |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | |
| `Permissions-Policy` | `display-capture=(), geolocation=(), hid=(), idle-detection=(), midi=(), payment=(), serial=(), usb=()` | Turns off what neither the site nor any game may use. Features a game can be granted through its iframe `allow` list (fullscreen, gamepad, autoplay, motion sensors, camera, microphone, clipboard) are **not** listed: a feature the page's header restricts can never be delegated to the iframe ([game-player.md](./game-player.md) section 6). `browsing-topics` is not listed either: Chromium dropped the Topics API and logs an error for the unknown name (found by CI, 2026-12-05). |
| `X-Frame-Options` | `DENY` | The enforced `frame-ancestors 'none'` refuses framing; this header does the same for old browsers that do not read it (and would again if the policy were set back to report-only). |
| `Origin-Agent-Cluster` | `?1` | Game hosts are the same site (section 2). |

HSTS is set at the proxy; see [../deployment.md](../deployment.md).

### Nonce, not hashes (decided in P1-FE-10)

- `proxy.ts` makes a fresh 128-bit nonce for every page request, puts the policy on the request headers and
  the response, and hands the nonce to the render in `x-nonce`. Next.js reads the nonce from the policy on
  the request and puts it on its own inline and framework scripts by itself; the root layout reads
  `x-nonce` (`requestNonce()` in `lib/request-nonce.ts`) for ours (the Consent Mode, theme and sidebar
  scripts and the JSON-LD).
- Pages already render per request over a tagged data cache
  ([FE-0012](./decisions/FE-0012-dynamic-pages-over-a-tagged-data-cache.md)), so the nonce costs no
  caching. A hash-based policy would need a hash for every inline script Next.js writes, which change with
  each page and build; a nonce needs nothing.
- Radix adds a `<style>` element while a dialog is open (its scroll lock). `StyleNonce` from `@zappyo/ui`,
  rendered once in the root layout, hands the nonce to the helper it uses (`get-nonce`), so that element
  carries the nonce too.
- The proxy skips `/api/`, `/_next/static`, `/_next/image`, `favicon.ico` and link prefetches.
- While maintenance mode is on, the proxy answers with its own page (FE-0028); the policy goes on that
  answer too, and the page's one `<style>` carries the nonce. The page has no script.
- Zod compiles schemas with `new Function` and probes for it once. The browser sets `z.config({ jitless:
  true })` in `instrumentation-client.ts`, so nothing in the browser needs `eval`. The server keeps the
  compiled mode.

Rules:

- The CSP is **enforced** since P8-FE-07 (`CONTENT_SECURITY_POLICY_REPORT_ONLY = false` in
  `security-headers.ts`, [FE-0034](./decisions/FE-0034-enforced-content-security-policy.md)): the header is
  `Content-Security-Policy` and there is no report-only copy. Setting the flag back to `true` is the one-line
  way back to report-only if a release breaks on the policy.
- Every Playwright test fails on a policy violation: `tests/support/csp-test.ts` listens to
  `securitypolicyviolation` in every page (testing.md section 4). In production the reports reach the API
  (above) and are counted in Sentry as `csp-violation`, grouped by directive and blocked host; they are
  reviewed after launch.
- The built client bundle is scanned in CI (`pnpm web:bundle-scan`, `scripts/client-bundle-scan.ts`): no
  source map, no value of a secret variable from the environment, no secret-looking string (private keys,
  database and Redis URLs with a password, storage and GitHub keys, the Turnstile secret) and no server-only
  module.
- Inline scripts we need (the theme script, JSON-LD) carry the nonce.
- Adding a host to the CSP is a reviewed change inside a provider adapter, never an admin text field.
- The list of allowed external game hosts comes from the API and is part of the `frame-src` builder: the
  proxy reads `trustedExternalDomains` from `GET /v1/settings` at most every five minutes (by default;
  `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS` changes it, and the end-to-end tests use one second), keeps the last
  list when the API fails, and leaves out any value that is not a plain domain
  (`apps/web/lib/external-frame-sources.ts` and `services/trusted-domains.service.ts`, [FE-0016](./decisions/FE-0016-external-frame-hosts-from-public-settings.md)).
- Ad provider and consent tool hosts come the same way (P5-FE-13): `GET /v1/settings` sends `adSources`
  (the enabled providers and the consent tool), and the proxy adds each one's fixed list from
  `adCspSources` in `@zappyo/ad-providers` (`PROVIDER_CSP_SOURCES`, `CONSENT_TOOL_CSP_SOURCES`) to
  `script-src`, `frame-src`, `img-src` and `connect-src`; a disabled provider adds nothing. Only
  `adsense_display` has hosts today (`internal_promo` and `test` load nothing from outside; `h5_games_ads`
  runs inside the game document). The consent tool `COOKIEBOT` (P8-FE-13,
  [FE-0036](./decisions/FE-0036-cookiebot-consent-adapter.md)) adds `https://consent.cookiebot.com` and
  `https://consentcdn.cookiebot.com` to `script-src` and `connect-src`, the CDN to `frame-src`, and
  `https://imgsct.cookiebot.com` and the CDN to `img-src`, only while it is chosen; `NONE` and `STUB` add
  nothing. Its `<script>` carries the nonce, and Cookiebot puts that nonce on the scripts and styles it adds. The AdSense list is our reading of the hosts its code uses and is checked
  against the policy's reports once real ads serve (P5-FE-07, blocked on approval); Google recommends a
  nonce with `'strict-dynamic'` instead, which this policy does not use. The one setting source
  (`createCspSettingsSource`, `fetchCspSettings`) reads trusted domains and ad sources together.
- **Google Analytics hosts** (P7-FE-06, [FE-0031](./decisions/FE-0031-analytics-client-page-markers-and-public-ids.md)):
  the same settings read also gives `googleAnalyticsMeasurementId`. Only while it is a real id
  (`G-` and 4 to 20 letters or digits, `googleAnalyticsIdOf` in `apps/web/lib/google-analytics-csp.ts`) does
  the proxy add Google's documented Google-tag hosts, passed to the builder as `analyticsSources`:
  `script-src https://*.googletagmanager.com`; `img-src https://*.google-analytics.com
  https://*.googletagmanager.com`; `connect-src https://*.google-analytics.com https://*.analytics.google.com
  https://*.googletagmanager.com`; no frames. Without an id nothing is added. The tag itself loads only after
  consent; the policy only allows it. Our own events go to `/api/v1/analytics/events`, which
  `connect-src 'self'` already covers.
- **Form sources** (Phase 6, [decision 0028](../decisions/0028-phase-6-submission-rules.md) section 8;
  on every page since P8-FE-07, [FE-0034](./decisions/FE-0034-enforced-content-security-policy.md)):
  `formCspSources({ storageUploadOrigin })` in `apps/web/lib/page-csp-sources.ts` gives the proxy, as the
  builder's `pageSources`, Turnstile (`https://challenges.cloudflare.com`, decision 0029) in `script-src`
  and `frame-src`, and the storage upload origin (`STORAGE_UPLOAD_ORIGIN`, else `STORAGE_PUBLIC_ENDPOINT`,
  else `STORAGE_ENDPOINT`) in `connect-src`. They were per page (the forms' pages only, FE-0030); a page
  reached by one of our links keeps the policy of the first page the visitor opened (client navigation),
  so with the policy enforced they must be on every page. The widget's script itself still loads only
  where a form needs it ([FE-0030](./decisions/FE-0030-bot-check-adapter-and-per-page-csp-sources.md)).

## 4. Rich text and other content

- CMS pages, blog posts and game descriptions are **sanitised by the backend** before they are stored and
  again before they are sent. The website still treats them as untrusted.
- Rich text is rendered through **one** component (`RichText`), which sanitises once more with an
  allow-list (headings, paragraphs, lists, links, images, tables, basic formatting). No `<script>`,
  `<iframe>`, `<object>`, event attributes, inline styles or `javascript:` links survive. The allow-list is
  the shared one in `@zappyo/validation` (`rich-text-rules.ts`), which the API sanitiser and the admin
  viewer already use ([AD-0010](../adminpanel/decisions/AD-0010-tiptap-editor-and-dompurify-viewer-on-shared-rules.md)).
  Built in P3-FE-04: `components/rich-text.tsx` is a server component that cleans the text with
  `lib/sanitize-rich-text.ts` (sanitize-html, `server-only`, the same settings as the API sanitiser: links
  only to `http`/`https`, our pages or `mailto:`, images only from our assets host, external links get
  `rel="noopener nofollow"`), so no sanitiser is sent to the browser.
- After cleaning, `lib/rich-text-layout.ts` (P4-FE-07) adds markup of the website's own, never the admin's:
  heading `id`s from `headingAnchor` (only `[a-z0-9-]`), a `div` with `tabindex="0"` around each table, and
  `loading="lazy" decoding="async"` on images. The allow-list itself is unchanged (decision 0025 point 6).
- `dangerouslySetInnerHTML` is allowed in exactly five files: `rich-text.tsx` (after sanitising),
  `json-ld.tsx` (see below), `theme-script.tsx` and `sidebar-script.tsx` (fixed scripts that run before
  first paint; a `<script>`'s text cannot be passed as React children without breaking it), and
  `consent-mode-script.tsx` (Google Consent Mode's defaults, built only from constants, P5-FE-06). ESLint
  forbids it everywhere else.
- Everything else is rendered as text by React, which escapes it.
- JSON-LD is built from objects with a serializer that escapes `<`, `>` and `&`, so a game title cannot
  break out of the script tag.
- Search text and other query parameters are validated with Zod and shown only as escaped text.
- Images in rich text may come only from our assets host.

## 5. Links

- Links to our own pages are built with `lib/routes.ts`.
- External links open with `rel="noopener noreferrer"`.
- Links that come from developers or visitors (developer website, links inside submitted text) also get
  `rel="nofollow ugc"` and must be `http` or `https`. Any other scheme is dropped.
- Redirect targets (after login, after email verification) accept only relative paths on our own site.
  A full URL in a `next` parameter is ignored.
- Share links contain only the public page URL.

## 6. Cookies, sessions and CSRF — the client side

- The player session cookie is `__Host-zappyo_session`: HTTP-only, Secure, SameSite=Lax, set by the API.
  **JavaScript cannot read it and must never try.**
- An anonymous visitor's vote is kept by the API's `__Host-zappyo_voter` cookie (HTTP-only, set only when
  they press Like or Dislike; [BE-0022](../backend/decisions/BE-0022-ratings-and-the-anonymous-voter.md)).
  The website does not read or copy it.
- The website never stores a session id, token or password in `localStorage`, `sessionStorage` or a
  readable cookie.
- The browser calls the API at same-origin `/api/*`, so the cookie is sent automatically and no cross-origin
  setup exists to get wrong.
- Every state-changing request (`POST`, `PATCH`, `PUT`, `DELETE`) sends the `X-CSRF-Token` header. The API
  client adds it; nobody adds it by hand. The token is obtained from the API together with the session
  state and kept in memory only.
- On `403 CSRF_FAILED`, the API client reads the session again and repeats the request once, only when
  that gives a new token (`services/api-client.ts`, `services/csrf-token.ts`;
  [FE-0025](./decisions/FE-0025-player-session-in-the-browser-and-closed-registration.md)). Logout and
  account deletion clear the in-memory session and token; the page then shows the logged-out state.
- After login, `next` is followed only when it is a path on this site (`safeNextPath`), so a link cannot
  send a player to another site.
- Login and register forms: no autocomplete tricks, correct `autocomplete` attributes, error messages that
  do not reveal whether an email exists.
- Anonymous visitors have no session. Their favorites and recently played stay on the device.
- While logged in, those lists are a copy of the account's; logout and account deletion empty them, so the
  next person on a shared device starts clean
  ([FE-0026](./decisions/FE-0026-account-library-sync-and-saved-progress.md)).
- The public forms without an account, the contact form (`/contact-us`) and the game report dialog
  (P6-FE-07, P6-FE-08), send the bot-check token (decision 0029) and an `Idempotency-Key`: a new UUID for
  new data, the same one while the same data is retried (`useIdempotencyKey`), so a double click or a retry
  after a lost answer stores one message. The token is not part of the data the key follows; after a refused
  send the widget runs again. What a visitor types is sent and shown as plain text, never as HTML. A report
  attaches the page address without its query or fragment, the window size and the game's build, and nothing
  else about the visitor. A `429` shows the wait from `Retry-After` and keeps what was typed
  (`lib/form-messages.ts`).

## 7. Secrets and configuration

- Only variables starting with `NEXT_PUBLIC_` reach the browser. **Never** a key, password, token or
  internal host name. The website uses none: what the browser needs (the game domain, the bot-check site
  key, the Sentry DSN) is read on the server and passed down as props.
- Server-only values (the internal API URL, the revalidation secret) are read in `lib/config.ts` in a
  server-only module. Importing it from a client component fails the build.
- Ad publisher ids and unit ids are public by nature and come from the API. Provider API credentials for
  reporting never leave the backend.
- Source maps are not served publicly in production (`productionBrowserSourceMaps: false`, written out in
  `next.config.ts`); CI uploads them to Sentry once the owner's project exists (Blocked).
- **Error tracking** ([FE-0032](./decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md)):
  the server reports render errors (`instrumentation.ts`, `onRequestError`), the error boundaries and API
  contract errors; the browser loads Sentry's SDK (`features/monitoring`) only when `SENTRY_DSN` is set and
  the visitor allowed analytics, and stops it if the consent is withdrawn. Every event goes through the
  scrubber of `@zappyo/monitoring`. The DSN reaches the browser from the root layout; its key is public by
  design (browsers send it with each report) and it carries no secret part.
- Error pages show a friendly message and, at most, a request id. Never a stack trace.

## 8. Internal endpoints

- `/internal/revalidate` and `/internal/health` are for our own systems.
- `/internal/revalidate` requires a secret header, compares it in constant time, accepts only known tag
  names, and is blocked from the public internet at the proxy.
- No internal endpoint returns data about visitors.

## 9. Third-party scripts

- A third-party script is loaded only by a reviewed adapter (ad provider, consent tool, analytics).
- No script loads before consent allows it (see [ads-and-consent.md](./ads-and-consent.md)).
- No admin field can add a `<script>`, an inline handler or a new CSP host.
- Where a provider supports it, load with Subresource Integrity or from a fixed versioned URL.
- A failing third-party script must never break the page: every adapter has a timeout and an error boundary.
- The bot-check widget (Turnstile, decision 0029) is the one script a form loads: `features/bot-check`
  adds `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit` only when a protected form
  shows its widget, gives up after 15 seconds, and then says so with Try again. It is a security measure,
  not advertising, so it does not wait for consent.
- On a cross-origin isolated game page (FE-0035) the browser blocks any script or frame from another site
  that does not allow it (`Cross-Origin-Resource-Policy`, or a frame's own COEP). The consent tool, Google
  Analytics and the bot check in the report dialog may not load there; this is not verified, as tests never
  reach Google or Cloudflare.

## 10. Data on the device

| Key | Holds | Rule |
|---|---|---|
| Favorites | A list of game slugs, newest first | No personal data. Size-limited. |
| Recently played | A list of game slugs with the time played (latest 50, `RECENTLY_PLAYED_LIMIT`) | Same |
| Theme, sidebar state | Simple values | — |
| SDK progress | Not kept on the device: only a logged-in player with a confirmed email saves it, in the account | — |

- Everything read from `localStorage` is validated with a Zod schema. Bad data is thrown away, not trusted.
- Storage keys have one prefix (`zappyo:`) and a version, so the format can change safely.
- Storage access is wrapped in try/catch: private browsing or a full disk must not crash the page.

## 11. Uploads from the public site

The only public uploads are the developer's game files on `/submit-game` and, after a change request,
on `/submit-game/status` (Phase 6, built in P6-FE-03 and P6-FE-09).

- Files go **straight to private quarantine storage** with signed multipart URLs issued by the API
  (`@zappyo/upload-client` with the website's adapter, `features/submissions/lib/submission-upload-api.ts`).
  They never pass through the website server or the API. The storage origin is in `connect-src` on every
  page since P8-FE-07 (section 3, form sources).
- The client checks file type and size against the settings first (`file-checks.ts`) for a fast, friendly
  error. The real checks happen on the server and in the scan; the client check is only for convenience.
- The form has bot protection, rate limits (server side), an `Idempotency-Key` and email verification.
- The website never shows or links an uploaded file back to the public.

**The developer's tokens** ([decision 0028](../decisions/0028-phase-6-submission-rules.md) sections 5 and 8):

- The **upload token** from create, and the fresh one the status page asks for, live only in the page's
  memory (React state). They go in the `x-submission-token` header, never in an address, and are never
  stored on the device or logged (`ApiRequestOptions.headers` are never logged).
- The **emailed tokens** (`/submit-game/verify?token=…`, `/submit-game/status?token=…`): the server never
  reads them. The page takes `token` out of the address at once with `history.replaceState`
  (`features/submissions/lib/address-token.ts`), checks its shape, and sends it in a request body. It is in
  no link, attribute or text of the page afterwards (browser-tested). Both pages send
  `Referrer-Policy: no-referrer` (a `next.config.ts` header rule after the site-wide one, and the
  `referrer` meta), are `noindex, nofollow`, and their responses are `no-store`. Next.js's inline router
  data still holds the address the page was requested with; it stays in the page and is never sent on.
- A token that is missing or malformed is never sent to the API; an unknown, used or expired one gets the
  API's single answer, so the page cannot tell anyone more than "not valid" or "expired or already used".

## 12. Checklist for a frontend change

- [ ] No new place renders HTML from data.
- [ ] No URL, redirect target or iframe source comes from user input.
- [ ] No secret behind `NEXT_PUBLIC_`; no secret in client code.
- [ ] State-changing calls go through the API client (CSRF header added).
- [ ] New `postMessage` types have a schema, a capability and a rate limit.
- [ ] New third-party host added only inside an adapter and the CSP builder.
- [ ] Data from `localStorage` is validated.
- [ ] Tests cover the unsafe input case (a script tag in a title, a `javascript:` link, a message from the
      wrong origin).
