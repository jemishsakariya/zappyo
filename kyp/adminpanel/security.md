# Admin Panel — Security

Security rules for `apps/admin`. Project-wide security is in [../security.md](../security.md). Login,
sessions and permission enforcement on the server are in
[../backend/auth-and-permissions.md](../backend/auth-and-permissions.md).

The admin panel is the most powerful part of Zappyo. Someone who controls an admin session controls the
site. At the same time, admins look at **untrusted content every day**: uploaded games and text submitted by
strangers. This file is about keeping those two facts apart.

> **Status:** built and verified against the code (2026-12-17). Every rule below is in `apps/admin` or the
> API, and the security review of [Phase 8](./plans/phase-8-production-hardening.md) (P8-AD-05) tests them
> against the production build of the panel. [Section 15](#15-verified-state) lists each rule with the test
> that proves it, and says plainly what is not tested or not built. Still open: the same run on the
> production stack with real domains and Cloudflare (P8-AD-10) and the admin host's extra protection
> (P8-AD-06), both blocked on the owner.

## 1. What we protect against

| Threat | Example | Main protection |
|---|---|---|
| Stolen or guessed admin login | Password reuse, phishing | Strong password hashing, lockout and optional two-factor that each admin can turn on (server, decision 0019); rate-limited login |
| Session theft | Script reads the cookie | HTTP-only `__Host-` cookie; strict CSP; no third-party scripts |
| Cross-site request forgery | Another site makes the admin's browser send a request | CSRF token + Origin check on every state-changing request |
| Script injection through content | A developer submits a game description containing a script | Submitted text is rendered as plain text; rich text is sanitised; no raw HTML fields |
| A malicious game attacking the admin | An uploaded build tries to read admin data during preview | Preview runs on its own host under the game domain in a sandboxed frame; admin cookies never go there, and requests the game sends to the admin site are refused by the `Origin` check and the CSRF token |
| Clickjacking | The panel is framed by another site | `frame-ancestors 'none'` |
| A lower-privilege admin doing too much | A reviewer publishes a game | Permission check on every API route; the UI only mirrors it |
| Leaking that the panel exists or what it contains | Search engines index admin URLs | `noindex` everywhere; no public links to the panel |
| Abuse after a mistake | Nobody knows who changed a setting | Audit log of sensitive actions |

## 2. Isolation on its own subdomain

- The admin panel is a **separate app on its own subdomain**
  ([AD-0001](./decisions/AD-0001-separate-next-app-on-its-own-subdomain.md)). It shares no code bundle, no
  cookies and no login with the public site.
- The admin session cookie is `__Host-zappyo_admin`: HTTP-only, Secure, SameSite=Lax, no `Domain`
  attribute. The browser sends it **only** to the admin site, never to the public site or the game domain.
- The admin browser calls the API at the same origin under `/api/*`
  ([decision 0008](../decisions/0008-same-origin-api-through-the-proxy.md)), so there is no cross-origin
  API access to configure or get wrong.
- A player session can never open an admin route, and an admin session means nothing on the public site.
- In production the admin subdomain can additionally be limited at the firewall (for example Cloudflare
  Access or an IP allowlist). **Not chosen and not built:** it is an owner question
  ([decision 0031](../decisions/0031-phase-8-production-rules.md) section 1; P8-AD-06 is blocked).

## 3. Never indexed

- Every response carries `X-Robots-Tag: noindex, nofollow, noarchive`.
- The root layout also sets the robots meta tag (`<meta name="robots" content="noindex, nofollow, noarchive">`).
- The admin site serves a `robots.txt` that disallows everything (`app/robots.ts`).
- No page of the public site links to the admin panel. Not covered by an automated test yet: the staging
  check that no sitemap holds an admin URL is part of P8-AD-06, which is blocked.

The first three are tested in `security-headers.spec.ts`.
- The login page shows nothing about the system: no version numbers, no hints about which accounts exist.

## 4. Strict Content Security Policy

The admin panel loads **nothing from third parties**: no ad code, no analytics tags, no fonts or scripts
from a CDN. Fonts are self-hosted. This makes a strict policy possible.

The policy is **enforced** (not report-only) from Phase 1. It is built in one place,
`apps/admin/lib/security-headers.ts`; `proxy.ts` creates a fresh nonce for every page request and sends the
policy, and the root layout gives the nonce to the theme script and to `StyleNonce` (Radix's scroll-lock
`<style>`). Tested since Phase 1 (`apps/admin/tests/security-headers.spec.ts`), on every route of the role
matrix since P8-AD-05, and the builder on its own in `lib/security-headers.test.ts`.

The final policy (production values, `buildContentSecurityPolicy`):

| Directive | Value | Why |
|---|---|---|
| `default-src` | `'self'` | Deny by default |
| `script-src` | `'self'` plus a per-request nonce | No inline scripts without the nonce, no `eval`. Zod runs in jitless mode in the browser (`instrumentation-client.ts`) so it never tries `new Function` |
| `style-src` | `'self'` plus the nonce | Tailwind compiles to files |
| `style-src-attr` | `'unsafe-inline'` | React and Radix set sizes and positions as `style="…"`; an attribute cannot carry a nonce and cannot run code |
| `img-src` | `'self'`, `data:`, `blob:`, the media host | Upload previews. The media host (the origin of `STORAGE_MEDIA_PUBLIC_BASE_URL`) since P2-AD-02 |
| `font-src` | `'self'` | Self-hosted fonts |
| `connect-src` | `'self'`, the storage upload host, Sentry's ingest origin while `SENTRY_DSN` is set | API calls, and the direct multipart uploads: the origin of `STORAGE_PUBLIC_ENDPOINT`, or of `STORAGE_ENDPOINT` when that is empty, since P2-AD-02; the error reports (P8-PL-08, [BE-0040](../backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)) |
| `frame-src` | `'none'` | On the two preview routes only, the build preview (`/games/{id}/builds/{id}/preview`, P2-AD-19) and a submission's preview (`/submissions/{id}/preview`, P6-AD-03), the game hosts: `{GAME_DOMAIN_PROTOCOL}://*.{GAME_DOMAIN}`. CSP has no `preview-*` pattern, so the source is every game host; the game's own `frame-ancestors` already limits framing to the admin origin. `proxy.ts` picks the list by path (`isPreviewPath` in `lib/routes.ts`: `isBuildPreviewPath` or `isSubmissionPreviewPath`) |
| `frame-ancestors` | `'none'` | The panel can never be framed |
| `base-uri` | `'none'` | No base tag tricks |
| `form-action` | `'self'` | Forms post only to us |
| `object-src` | `'none'` | No plugins |
| `upgrade-insecure-requests` | (present) | Only when `ADMIN_ORIGIN` is `https://` |

In development only, `script-src` adds `'unsafe-eval'` (React rebuilds server error stacks with it) and
`style-src` becomes `'self' 'unsafe-inline'` (the Next.js dev tools inject `<style>` without a nonce).

The other headers, with their final values:

| Header | Value | Set by | Tested |
|---|---|---|---|
| `X-Robots-Tag` | `noindex, nofollow, noarchive` | `next.config.ts` (`staticSecurityHeaders`), every response | `security-headers.spec.ts`, every route and `robots.txt` |
| `X-Content-Type-Options` | `nosniff` | `next.config.ts`, every response | `security-headers.spec.ts` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `next.config.ts`, every response | `security-headers.spec.ts` |
| `Permissions-Policy` | `display-capture=(), geolocation=(), hid=(), idle-detection=(), midi=(), payment=(), serial=(), usb=()`; features a previewed game may be granted are left alone, as on the website | `next.config.ts`, every response | `security-headers.spec.ts` (`geolocation=()`), `lib/security-headers.test.ts` |
| `X-Frame-Options` | `DENY` (for browsers without `frame-ancestors`) | `next.config.ts`, every response | `security-headers.spec.ts` |
| `Origin-Agent-Cluster` | `?1` | `next.config.ts`, every response | `lib/security-headers.test.ts` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | `proxy.ts` on every page when `ADMIN_ORIGIN` is `https://` (`next.config.ts` headers are fixed at build time, and the Docker image must be the same in every environment, P1-PL-07); in production the reverse proxy replaces it with the same value on every response of the admin host (`infrastructure/proxy/production/snippets/hsts.conf`) | The value: `lib/security-headers.test.ts`. The proxy's header on the admin host: no automated test (the browser tests run on plain HTTP) |
| `Cache-Control` | `private, no-cache, no-store, max-age=0, must-revalidate`: every panel page renders per request (the root layout reads the nonce), so Next.js sends it | Next.js | `security-headers.spec.ts` (`no-store` on every route) |
| `X-Powered-By` | not sent (`poweredByHeader: false`) | `next.config.ts` | — |

**Ad code never runs in the admin panel.** Ad settings screens show identifiers and switches. To see how a
placement looks, the admin opens the public site.

## 5. Session and idle timeout

- The session is created and owned by the server. The browser holds only the opaque cookie.
- Idle timeout and maximum lifetime are enforced by the server. The UI warns before the idle limit and shows
  a **Sign in again** dialog on `401` without losing unsaved input. See
  [roles-and-permissions.md](./roles-and-permissions.md).
- Nothing sensitive is kept in `localStorage` or `sessionStorage`: no tokens, no personal data, no drafts of
  submitted content. Only two UI preferences in `localStorage`: the theme (`zappyo:admin-theme:v1`) and the
  sidebar state (`zappyo:admin-sidebar:v1`); a list's page size lives in the URL. Nothing in
  `sessionStorage` or IndexedDB, and the session cookie cannot be read from the page
  (`security-review.spec.ts`).
- Signing out ends the session on the server, clears the in-memory query cache and the CSRF token, and
  loads `/login` as a new page. A panel page restored from the browser's back-forward cache reloads itself,
  so Back after sign-out meets the guards and shows sign-in, never panel data.
- Changing a password or turning two-factor on signs out the account's other sessions; a manager resetting
  an admin's two-factor signs that admin out everywhere.
- Admins can see and end their own sessions on `/account`.

## 6. CSRF

- Every `POST`, `PATCH`, `PUT` and `DELETE` sends the `X-CSRF-Token` header. The API also checks the `Origin`
  header. Both rules are in [../api-design.md](../api-design.md).
- The token is tied to the session and delivered with the session data. The API client adds it
  automatically; no feature code handles it.
- A `403 CSRF_FAILED` answer makes the client fetch a fresh token once and tell the user to try again. It
  never retries a state-changing request silently.
- `GET` requests never change anything, so links and image tags cannot trigger actions.

## 7. Rendering untrusted content safely

Content is **untrusted** when it was written by someone outside the team: developer submissions, contact
messages, game reports, external URLs, file names inside an uploaded ZIP, processing logs that echo file
names.

| Content | How the admin panel shows it |
|---|---|
| Submission text, contact messages, report text | As plain text. React escapes it. Line breaks are kept with CSS, not HTML. |
| Links submitted by outsiders (developer website, demo URL) | Shown as text with a separate "Open" button. Opens in a new tab with `rel="noopener noreferrer nofollow"`. Only `http` and `https` are made clickable. Built on the submission review screen and the developer screen (`OutsideLink` in `components/inbox`, fixed in P8). |
| Images submitted by outsiders | Shown only after the server has re-encoded them. Never loaded from an outside URL. A submission's icon and screenshots are the API's WebP copies, `GET /v1/admin/submissions/{id}/files/{fileId}/image`, on the panel's own origin (`img-src 'self'`); the upload itself is never shown (P6-AD-03). |
| File names and paths from a ZIP | Plain text in a monospace list. Never used to build a link or a path on the client. |
| Processing and scan logs | Plain text in a `<pre>` block. |
| Rich text written by admins (pages, posts, descriptions) | Rendered only through the one sanitised viewer, `RichTextViewer` (`components/rich-text`), which cleans it again with DOMPurify on the rules the server uses ([AD-0010](./decisions/AD-0010-tiptap-editor-and-dompurify-viewer-on-shared-rules.md)). It renders nothing on the server. |
| Emails to developers | Built from server-side templates. Admin-typed text is inserted as text, not HTML. |

Hard rules:

- `dangerouslySetInnerHTML` is allowed in three files of the admin panel only: the sanitised rich-text
  viewer (`components/rich-text/rich-text-viewer.tsx`) and the two before-paint scripts,
  `features/theme/components/theme-script.tsx` and `components/layout/sidebar-script.tsx` (fixed strings
  with no outside input, carrying the request's nonce). An ESLint rule forbids it everywhere else
  (`packages/config/eslint/react.js`, tested in `react.test.js`).
- Rich text is sanitised on the server before it is stored **and** in the viewer before it is shown.
- Never build HTML strings in feature code.

## 8. Previewing untrusted games

Uploaded games are executable content from strangers. Malware scanning helps but is never trusted alone.

- The preview loads the build from `https://preview-{gameKey}.<GAME_DOMAIN>/{token}/{buildId}/…` — a different
  origin from the admin site. The admin cookie is host-only, so **it is never sent there**, and the game
  cannot read the admin page. The preview host is the same *site* as the admin site, so a request the game
  sends to `admin.zappyo.games` would carry the admin cookie; the API refuses it with the exact `Origin`
  check and the CSRF token, and a test covers this
  ([decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md),
  [AD-0006](./decisions/AD-0006-untrusted-game-preview-on-the-game-domain.md)).
- Access to an unpublished build needs a **short-lived signed preview token** issued by the API to an admin
  with `games.preview`. The token is valid for one build only and expires quickly. A developer submission's
  preview works the same way on `preview-{previewKey}.<GAME_DOMAIN>`, with a token issued to an admin with
  `submissions.review` for a clean ZIP whose preview build is ready (P6-AD-03, decision 0028 section 5); the
  panel reads the key and build from that address and frames it only when it is on the game domain the
  panel is configured with.
- The frame uses the `sandbox` attribute with the smallest set of allowances the game player needs. It never
  allows top-level navigation of the admin page, and it limits popups and downloads the same way the public
  player does. The exact attribute list is defined once in
  [../frontend/game-player.md](../frontend/game-player.md) and reused here.
- The frame gets a restrictive `allow` (Permissions Policy) list: `gamepad` and `autoplay`, which every game
  gets, `fullscreen` when the game allows it, and only the permissions the game configuration grants.
- Messages from the game arrive through `postMessage`. The admin page accepts a message only if its origin
  is the expected preview origin and its source is the preview frame, and validates its shape with the
  shared schema. It never sends session data, tokens or admin information to the game.
- The two preview screens (a build's and, from P6-AD-03, a submission's) are the **only** admin routes whose
  CSP allows a frame, and only from the game domain.
  The policy belongs to the document, so the preview must be a page the browser loaded in full: every link
  to it is a plain `<a>` (the row menu's `fullPageLoad`), and the screen reloads itself in full when it was
  reached by a client-side route change, for example Back after the breadcrumb (`useFullPageLoad`). Until
  then it shows "Opening the preview…" and frames nothing. Built in P2-AD-19
  ([AD-0011](./decisions/AD-0011-build-preview-loaded-in-full.md)).
- Admins are told on screen that the preview is untrusted content.
- **Tested (P2-AD-19).** End-to-end scenario 5 opens the panel's preview screen signed in and plays a build
  through the real proxy: no request to the game host carries a cookie. A `POST` from the game to the admin
  API, with the admin cookie attached, is refused `403 CSRF_FAILED` (the session is accepted, the origin is
  not: Chromium sends the game's origin, Firefox and WebKit `null` because the game's documents have no
  referrer). The browser already stops that call first: the game's own `connect-src` allows only its
  network allowlist, so the test switches the game's policy off to reach the API.
- **Tested (P6-AD-09).** `apps/admin/tests/submissions.spec.ts` opens a submission's preview with a full
  page load, checks that only that page's policy has the game hosts in `frame-src` (the review screen has
  `'none'`), plays the scanned build from the API's private address with no cookie sent to the game host,
  and finds no policy violation on the way; an unsafe archive gets no preview.

## 9. No unrestricted script injection through CMS or ad fields

- There is **no "custom HTML", "custom script" or "head code" field** anywhere in the admin panel.
- The rich text editor has no raw HTML mode. Its allowed elements are a fixed list (headings, paragraphs,
  lists, links, images from the media library, tables, emphasis), the same list the server keeps
  (`@zappyo/validation`, `rich-text-rules.ts`). Pasted HTML is read only through those elements, so scripts,
  styles, frames and event attributes never enter the document. Links may be `http`, `https`, `mailto` or a
  path on our site; images only files of our media library. Embeds are limited to an allowlist if ever
  added, by a decision record.
- Ad providers are configured through **typed fields** (publisher id, unit id, format, switches). Each field
  is validated against a pattern by the shared schema. The reviewed provider adapter builds the actual ad
  tag. An admin cannot paste an ad snippet.
- Analytics and Search Console integrations take **identifiers only**, validated by pattern.
- `ads.txt` and robots rules are plain text with a validator. They are served as text files and never
  rendered as HTML.
- External game URLs are validated by the API (HTTPS, allowed domain, embeddable) before they can be saved.

## 10. Secrets in the UI

- Secret settings are **write-only** in the UI. The API never returns them. The only one an admin types
  in the panel is the AdSense reporting refresh token, on `/ads/providers/[providerId]`: its field
  (`SavedSecretField`) shows "Saved" and a **Replace** button, and an empty box keeps it (P5-AD-02). The
  SMTP password, storage keys and every other credential are environment variables of the server and never
  appear in the panel.
- Tested (`security-review.spec.ts`): a saved token never comes back in the provider, overview or dashboard
  answers (so never in the query cache, which holds only answers), nor in the audit entry or its drawer; the
  API's logger redacts it (`apps/api/src/common/logger/logger.test.ts`).
- Secrets are never logged by the client, never put in URLs, and never stored in the query cache.
- The public settings endpoint is a different endpoint with a different schema, so a secret cannot leak to
  the public site by mistake.

## 11. Audit trail

The API records sensitive actions; the admin panel shows them on `/system/audit-log` to users with
`audit-logs.view`. The UI's duties:

- Send a **reason** when the API asks for one. As built, the API asks for a reason on: rejecting a
  submission (and a message for Request changes), the emergency **Disable** and **Enable** of a game,
  **Hide game** from a game report (the same disable), and **Turn all ads off** and back on. Delete forever
  asks for the game's title to be typed and resetting another admin's two-factor asks for a confirm; neither
  sends a reason, and the audit log records who did it and when.
- Never offer a way to edit or delete audit entries.

Actions that must always appear in the audit log (each has its action key in `AUDIT_ACTIONS`,
`@zappyo/validation`, checked 2026-12-17):

| Area | Actions |
|---|---|
| Access | Sign-in, failed sign-in, sign-out, password change, own name change, two-factor turned on, off and reset, new recovery codes, one or all other sessions ended by the admin, sessions ended by a manager |
| Admin users | Create, disable, enable, role changes, role permission changes |
| Games | Create, publish, schedule, hide, archive, delete, restore, delete forever |
| Builds | Upload, retry, cancel, start-file change, activate (publish or rollback), delete, preview token issued (`game_builds.preview_issued`, built in the P2-PL-07 review) |
| Submissions | Approve, reject, request changes, convert to draft |
| Content | Publish and unpublish of pages and posts, restore revision |
| SEO | Robots and indexing changes, redirects |
| Ads | Provider enable/disable, credential replace, emergency switch, ads.txt change, consent settings |
| System | Any settings change, feature flag change, maintenance mode |

## 12. Upload authorisation

- The browser cannot upload anything without an **upload session** created by the API. Creating one needs
  the right permission (`builds.upload`, `media.manage`, or the permission of the form using the image field).
- The API issues signed URLs that are valid only for that session, that storage key and a short time. The
  key is chosen by the server. The client cannot choose where a file lands.
- Uploads go to the **private quarantine** area. Nothing uploaded is publicly reachable until the server has
  processed and approved it.
- Size and type limits are checked in the UI for a good experience and **enforced by the server** for safety.
- Storage credentials never reach the browser. Only short-lived signed URLs do.
- Cancelling an upload tells the API, which removes the uploaded parts.

## 13. Other rules

- **Dependencies:** the admin app follows the project dependency rules and the vulnerability scan in CI.
- **Error messages** never show stack traces, SQL, storage keys or internal host names. They show a plain
  message and the request id.
- **Source maps** are not served publicly in production (`productionBrowserSourceMaps: false`).
- **Error tracking** (P8-PL-08, [BE-0040](../backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)):
  with `SENTRY_DSN` set, the server reports request errors (`instrumentation.ts`) and the browser loads
  Sentry's SDK for staff (no consent banner: the panel has no visitors) and reports unhandled errors and what
  `global-error.tsx` catches; every event goes through the scrubber of `@zappyo/monitoring`. The panel reads
  no Sentry secret: the DSN's key is public by design.
- **Development helpers** (the `/api` rewrite in `next.config.ts`, any debug panel) are switched off in
  production builds.
- **Data exports** are not planned. If one is added later, it must be an explicit action that needs the view
  permission of that data, and it must never include secrets.

## 14. Security checklist for a new admin screen

- [ ] The page calls `requirePermission`, and every API call it makes is permission-checked on the server.
- [ ] No outside text is rendered as HTML.
- [ ] No new third-party script, font, image host or frame source.
- [ ] No secret is shown, logged or cached.
- [ ] Destructive actions confirm, and send a reason when required.
- [ ] Nothing sensitive is written to browser storage.
- [ ] If it embeds a game, it uses the shared preview frame component and nothing else.

## 15. Verified state

What the security review (P8-AD-05, 2026-12-17) checked against the production build of the panel, and how.
The browser tests start their own API and panel (`apps/admin/playwright.config.ts`) on plain HTTP; the whole
suite also runs every night against the release images behind the production proxy (P8-AD-10, decision
[0035](../decisions/0035-admin-suite-on-the-release-images.md)); real domains and Cloudflare wait for P8-AD-06.

| Rule (section) | Proof | State |
|---|---|---|
| Headers and the policy on every route; only `style-src-attr 'unsafe-inline'` relaxed; game hosts framed only on the two preview routes; a new nonce per response; no policy violation; the panel cannot be framed; `robots.txt` (3, 4, 8) | `security-headers.spec.ts` (5 tests), `lib/security-headers.test.ts` | Tested |
| HSTS from the production reverse proxy on the admin host (4) | `infrastructure/proxy/production/snippets/hsts.conf`; `tests/outside-access/src/security-headers.outside.test.ts` ("sends the admin headers") through the production proxy, run by `pnpm prod:check` in CI | Tested on the production-like stack; the real domains wait for P8-AD-06 |
| Cookie `HttpOnly`, `SameSite=Lax`, host-only, `Path=/`, at most twelve hours, unreadable from the page (2) | `security-review.spec.ts`; the `__Host-` name and `Secure` over HTTPS in the API's `admin-auth.routes.integration.test.ts` | Tested |
| CSRF: no token, a wrong token, a foreign, preview or `null` Origin, and no Origin each get `403 CSRF_FAILED` (6) | `security-review.spec.ts`, the API's `csrf.integration.test.ts`; the client's single token refresh in `services/api-client.test.ts` | Tested |
| No third-party request from any screen; no ad script or ad host (4) | `security-review.spec.ts` (every route), `advertising.spec.ts` | Tested |
| `dangerouslySetInnerHTML` only in the three allowed files (7) | The lint rule and `packages/config/eslint/react.test.js` | Tested |
| Outside text shown as text (7) | `security-review.spec.ts` (contact message, game report), `submissions.spec.ts`, `inboxes.spec.ts` | Tested |
| Outside links: text with an **Open** button, `rel="noopener noreferrer nofollow"`, `http`/`https` only (7) | The submission review screen and the developer screen (`OutsideLink` in `components/inbox`, `outside-link.test.tsx`) | Built. The developer screen used a plain link until P8; it now shares the submission screen's component |
| Preview: no admin cookie to the game host, token required, the game's call to the admin API refused, other origins' messages ignored (8) | `game-build-preview.spec.ts`, `submissions.spec.ts`, end-to-end scenario 5, `game-preview-frame.test.tsx` | Tested |
| Secrets never in an answer, the query cache, the audit entry or the logs (10) | `security-review.spec.ts`, `apps/api/src/common/logger/logger.test.ts` | Tested |
| Signed upload URL: at most 15 minutes, its own key only, cannot read, refused once expired (12) | `security-review.spec.ts`, `packages/storage/src/storage.integration.test.ts` | Tested |
| Browser storage: only the theme and sidebar keys (5) | `security-review.spec.ts` | Tested |
| Session: idle two hours, lifetime twelve hours, lockout, rate-limit message, password asked again (5) | `session-hardening.spec.ts`, `account.spec.ts`, `account-two-factor.spec.ts`, `two-factor.spec.ts` | Tested |
| No source maps; the gallery and the `/api` rewrite only when switched on (13) | `security-review.spec.ts`, `lib/env.test.ts` | Tested |
| Dependency scan (13) | CI job "Dependency audit and secret scan" (`pnpm audit --audit-level=high`) | In CI |
| Admin host behind Cloudflare Access or firewall rules; no admin URL in any sitemap (2, 3) | — | Blocked (P8-AD-06, owner question) |
