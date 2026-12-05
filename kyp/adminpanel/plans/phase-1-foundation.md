# Phase 1 — Foundation · Admin panel

| | |
|---|---|
| **Status** | Done |
| **Area** | Admin panel |
| **Depends on** | Root Phase 1 platform steps (monorepo, `packages/config`, `packages/ui`, `packages/validation`, Docker Compose). Backend Phase 1 (admin auth, sessions, two-factor, permissions, admin users and roles endpoints). |
| **Last updated** | 2026-12-05 |

## Goal

`apps/admin` exists and runs on port 3001. An admin can sign in with password and two-factor, sees a layout
shell that shows only what their permissions allow, and can manage admin users and roles. The shared building
blocks for tables, forms, dialogs and the four states exist, so every later screen is built the same way.

## Read first

- [../README.md](../README.md), [../folder-structure.md](../folder-structure.md), [../conventions.md](../conventions.md)
- [../ui-ux.md](../ui-ux.md), [../roles-and-permissions.md](../roles-and-permissions.md), [../security.md](../security.md)
- [../decisions/README.md](../decisions/README.md) — AD-0001 to AD-0004 and AD-0007 are first used here
- [../../api-design.md](../../api-design.md), [../../backend/auth-and-permissions.md](../../backend/auth-and-permissions.md)
- [../../frontend/ui-ux-design-system.md](../../frontend/ui-ux-design-system.md) — tokens and base components
- [../../plans/phase-1-foundation.md](../../plans/phase-1-foundation.md) — the phase overview

## In scope / Out of scope

- **In:** app skeleton, security headers, API client, server-state setup, login, two-factor, password reset,
  route guards, permission helper, layout shell, building blocks (table, form, feedback, status badge),
  admin users, roles, own account, welcome dashboard, first end-to-end tests.
- **Out:** any game, content, SEO, ads or analytics screen (Phases 2–7). The real dashboard (Phase 7). The
  rich-text editor, upload widgets, pickers and drag-and-drop wrappers (built in Phase 2 when first needed).

## Steps

### App skeleton

- [x] **P1-AD-01 — Create the admin app**
  - **Do:** Create the Next.js 16 app as `@zappyo/admin` on port 3001. Extend the shared TypeScript, ESLint
    and Tailwind config. Wire `packages/ui` tokens and fonts (self-hosted). Add `lib/env.ts` with validated
    environment variables. Add the development `/api` rewrite to the API on port 4000. Add root layout,
    `not-found` and `global-error` screens. Add `dev`, `build`, `lint`, `typecheck`, `test` scripts and
    register them in Turborepo.
  - **Where:** `apps/admin/` (root files, `app/layout.tsx`, `lib/env.ts`, `styles/globals.css`, `next.config.ts`)
  - **Depends on:** root platform steps for the monorepo and shared config.
  - **Done when:** `pnpm dev` serves the admin app on 3001 with the shared theme; a missing env variable
    stops the app with a clear message.
  - **Tests:** unit — env validation rejects a missing or malformed variable and names it.
  - **Built (2026-12-05):** `apps/admin` (`@zappyo/admin`) with the same tooling as the website: shared
    TypeScript, ESLint (`browser-app`, Next rules) and Vitest config, Tailwind v4 with `@zappyo/ui` tokens,
    self-hosted fonts (`lib/fonts.ts`), and `scripts/run-next.mjs` (loads the root `.env`, telemetry off).
    `lib/env.ts` checks `NODE_ENV`, `ADMIN_ORIGIN`, `API_INTERNAL_URL` and `ADMIN_API_REWRITE`;
    `instrumentation.ts` reads it at start, so a bad variable stops the server with its name (checked by
    hand: `ADMIN_ORIGIN` empty → "Invalid environment variables … ADMIN_ORIGIN: Invalid URL").
    `/api/*` is forwarded to the API only when `ADMIN_API_REWRITE=true` (development and tests); production
    leaves it off (security.md section 13). Root layout, `not-found`, `global-error`, a placeholder `/`
    (moved behind the guard by P1-AD-08), `/internal/health`, and `features/theme` (the before-paint theme
    script: saved choice, else the system setting). Zod runs jitless in the browser
    (`instrumentation-client.ts`) for the CSP of P1-AD-02. Checked by hand: `pnpm dev` and `next start`
    serve on 3001 with the shared theme and `/api/v1/settings` answers through the rewrite. Tests: unit —
    env validation (valid, each variable missing or malformed and named, all named at once); theme storage;
    the theme script (saved choice first, then the system setting, invalid values ignored).

- [x] **P1-AD-02 — Security headers and noindex**
  - **Do:** Send the headers from [../security.md](../security.md) on every response: content security
    policy with a nonce, `frame-ancestors 'none'`, `X-Robots-Tag`, `nosniff`, referrer policy, permissions
    policy, `no-store` on panel pages. Add the robots meta tag and a disallow-all `robots.txt`.
  - **Where:** `apps/admin/next.config.ts`, `apps/admin/proxy.ts`, `app/layout.tsx`, `app/robots.ts`
  - **Depends on:** P1-AD-01
  - **Done when:** the app works with the strict policy and the browser console shows no policy violations.
  - **Tests:** end-to-end — a response from a panel page and from the login page carries each required
    header; `robots.txt` disallows everything.
  - **Built (2026-12-05):** `lib/security-headers.ts` (policy builder, nonce, static headers), `proxy.ts`
    (nonce and the enforced policy on every page request), `next.config.ts` (static headers on every
    response, HSTS only on an `https://` origin), the root layout (nonce to the theme script and
    `StyleNonce`, robots meta `noindex, nofollow, noarchive`, per-request render so pages are `no-store`),
    `app/robots.ts` (disallow all). The final values are in [../security.md](../security.md) section 4.
    Admin browser tests live in `apps/admin/tests/` with their own Playwright config (port 3101, real API),
    like the website's ([../testing.md](../testing.md) section 2). Tests: unit — the exact production
    policy, no third-party host, development relaxations, upgrade only on HTTPS, nonce shape, static
    headers; Playwright — every header and the robots meta on a panel page and the 404 screen, a new nonce
    per response on every inline script, no CSP or permissions-policy violation with the theme script
    working, framing refused, `robots.txt` disallows all. The sign-in screen joins the header list in
    P1-AD-05.

- [x] **P1-AD-03 — Typed API client**
  - **Do:** Build the one fetch wrapper: same-origin `/api/v1/admin/…`, cookies included, `X-CSRF-Token` on
    state-changing methods, unwrap `{ data, meta }`, throw `ApiError` (code, message, details, requestId,
    status), signal on `401`. Types come from `@zappyo/validation`.
  - **Where:** `apps/admin/services/api-client.ts`, `services/api-error.ts`
  - **Depends on:** P1-AD-01; backend error format in place.
  - **Done when:** a sample call returns typed data and a failing call throws an `ApiError` with the request id.
  - **Tests:** unit — CSRF header only on `POST/PATCH/PUT/DELETE`; success unwrapping; error parsing for
    `400`, `403`, `409`, `422`, `500`; `401` triggers the unauthenticated signal; a non-JSON error body still
    produces a safe `ApiError`.
  - **Built (2026-12-05):** `services/api-client.ts` — `createApiClient({ baseUrl, fetch })` and the one
    browser instance `apiClient` (base `/api/v1/admin`, `credentials: 'same-origin'`, `cache: 'no-store'`).
    Methods: `get` (returns `data`), `list` (returns `{ data, meta }`), `send(method, path, schema)` and
    `sendWithoutData(method, path)` for changes. Every answer is checked against the shared Zod schema.
    The CSRF token is set by the session provider (`setCsrfToken`), read from `GET …/auth/session` when
    the client has none, and refreshed once after `403 CSRF_FAILED` without retrying the change
    (security.md section 6); `refreshCsrfToken()` is for after sign-in. `onUnauthenticated(listener)`
    fires on `401 UNAUTHENTICATED` only (not on a wrong password). `services/api-error.ts` — one
    `ApiError` (status, code, message, details, requestId, retryAfterSeconds) with two client codes,
    `NETWORK_ERROR` and `UNEXPECTED_RESPONSE` (non-JSON body or wrong shape: a generic message and the
    `X-Request-Id` header). Tests: unit — everything listed above plus `Retry-After`, the lazy and
    refreshed CSRF token, schema mismatch, network failure and the query string builder.

- [x] **P1-AD-04 — Server-state setup**
  - **Do:** Add the query client with defaults (stale time, retry safe reads only, no retry for writes) and
    its provider. Add the query-key factory convention with one example. Confirm
    [AD-0007](../decisions/AD-0007-tanstack-query-for-server-state.md) with the owner first.
  - **Where:** `apps/admin/services/query-client.ts`, `app/layout.tsx`
  - **Depends on:** P1-AD-03; AD-0007 accepted.
  - **Done when:** a test hook loads data, caches it and refetches after invalidation.
  - **Tests:** unit — writes are not retried; a `401` is not retried; the cache is cleared by the sign-out helper.
  - **Built (2026-12-05):** AD-0007 was already accepted by the owner (2026-12-04). TanStack Query
    5.108.4 (catalog). `services/query-client.ts`: `createQueryClient()` — reads fresh for 30 s, refetch on
    window focus, retried at most twice (1 s, 2 s, then up to 8 s apart) only for no answer, `429` or
    `5xx` (`shouldRetryRead`); writes never retried; `clearServerState()` cancels and clears everything
    (sign-out calls it in P1-AD-08). `components/providers/query-provider.tsx` in the root layout. The
    key-factory example is `features/auth/api/` (`authKeys`, `useMySessions`, `useEndMySession`, used by
    `/account` in P1-AD-19). Tests: unit — retry rules per status and the delays; a hook loads, a second
    hook gets the cached answer without a request, invalidation refetches; a `401` read is tried once; a
    failing write is tried once; `clearServerState` empties the cache.

### Authentication

- [x] **P1-AD-05 — Login screen**
  - **Changed by P1-AD-22 (2026-12-05):** two-factor is optional and off by default (decision 0019). A right
    password opens the page asked for when two-factor is off; `/two-factor/setup` is gone.
  - **Do:** Build `/login` with email and password, using the shared login schema. Handle wrong credentials,
    rate limit and disabled account with the messages in
    [../roles-and-permissions.md](../roles-and-permissions.md). Honour the `next` parameter, accepting only
    internal paths.
  - **Where:** `app/(auth)/layout.tsx`, `app/(auth)/login/page.tsx`, `features/auth/`
  - **Depends on:** P1-AD-03; backend admin login endpoint.
  - **Done when:** valid credentials move to the two-factor step; invalid ones show the right message.
  - **Tests:** component — each error message; submit disabled while sending; `next` with an outside URL is
    ignored.
  - **Built (2026-12-05):** `app/(auth)/layout.tsx` (one centred card, nothing about the system),
    `app/(auth)/login/page.tsx`, `features/auth/components/login-form.tsx` (React Hook Form with the shared
    `AdminLoginBodySchema`; after success it reads the new session's CSRF token and goes to
    `/login/two-factor` or `/two-factor/setup`, keeping `next`), `features/auth/lib/safe-next-path.ts`
    (only a path on this site; `//host`, `/\host`, control characters and schemes are refused),
    `features/auth/lib/auth-messages.ts`, and `lib/routes.ts` (the sign-in routes; P1-AD-12 adds the rest).
    **Plan change:** there is no "account disabled" message. The API answers a disabled or locked account
    exactly like a wrong password so it never reveals which accounts exist (backend
    auth-and-permissions.md, which wins), so the screen shows "Email or password is incorrect." for all of
    them; [../roles-and-permissions.md](../roles-and-permissions.md) section 8 is corrected. Browser tests
    get test admins from `apps/admin/tests/support/admin-accounts.ts` (row and invite in PostgreSQL as the
    seed does, then password and two-factor through the real API; sign-in rate-limit counters cleared in
    Redis before each sign-in) and their own API on port 4101 with `ADMIN_ORIGIN=http://localhost:3101`,
    which the API's exact Origin check needs. Tests: unit — `safeNextPath`, the messages, the routes;
    component — wrong password, rate limit (minutes), unexpected error, field checks before sending, the
    button disabled and sent once, the two next steps, an outside `next` ignored by the page;
    Playwright — the right password reaches `/login/two-factor?next=…`, a new admin reaches
    `/two-factor/setup`, a wrong password shows the message, axe clean in both themes, and `/login` joins
    the security-header checks.

- [x] **P1-AD-06 — Two-factor challenge**
  - **Do:** Build `/login/two-factor`: six-digit input that accepts paste and submits at six digits; switch
    to a recovery code; show remaining recovery codes after using one.
  - **Where:** `app/(auth)/login/two-factor/page.tsx`, `features/auth/`
  - **Depends on:** P1-AD-05; backend two-factor verify endpoint.
  - **Done when:** a correct code reaches the page named in `next` or the dashboard.
  - **Tests:** component — auto-submit at six digits; wrong code message; rate-limit message; recovery-code mode.
  - **Built (2026-12-05):** `app/(auth)/login/two-factor/page.tsx` and
    `features/auth/components/two-factor-challenge-form.tsx` (React Hook Form with the shared
    `TotpVerifyBodySchema`). The six-digit field keeps digits only, so a pasted `123 456` works, and sends
    itself at the sixth digit; a wrong code empties it and puts the focus back. "Use a recovery code"
    switches to a recovery-code field with a Verify button. After success the screen reads the full
    session's new CSRF token and replaces the URL with the checked `next` or the dashboard; after a recovery
    code it first says how many codes are left, with Continue. A `401 UNAUTHENTICATED` (the password step
    expired) shows "Your sign-in has expired" with a link back to `/login`. **Plan change:** the API did
    not say how many recovery codes were left, so `POST …/totp/verify` now answers `200` with
    `{ method, recoveryCodesLeft }` instead of `204` (`TotpVerifyResultSchema`; backend plan change log).
    Tests: component — auto-submit at six digits and only once, pasted code with a space, wrong code
    (message, empty field, focus), rate limit (minutes), recovery-code mode with the count and Continue,
    switching back, expired password step, an outside `next` ignored by the page; Playwright — a correct
    app code reaches `next`, a recovery code works once and shows the count, a wrong code shows the
    message, axe clean in both themes, and `/login/two-factor` joins the security-header checks. The
    fixture's `upcomingTotpCode()` uses the next 30-second step, which enrolment has not used.

- [x] **P1-AD-07 — Two-factor enrolment**
  - **Changed by P1-AD-22 (2026-12-05):** two-factor is optional and off by default (decision 0019). The
    wizard now lives at `/account/two-factor` inside the panel; the `(enrolment)` group is removed.
  - **Do:** Build `/two-factor/setup` as a three-step wizard: scan QR or copy the secret, confirm with a
    code, show recovery codes once with Copy, Download and the "I have saved these codes" tick box.
  - **Where:** `app/(enrolment)/two-factor/setup/page.tsx`, `features/auth/`
  - **Depends on:** P1-AD-06; backend enrolment endpoints.
  - **Done when:** a new admin cannot leave the wizard until enrolment is confirmed and the box is ticked.
  - **Tests:** component — Continue disabled until ticked; wrong confirmation code keeps the user on step 2.
  - **Built (2026-12-05):** `features/auth/components/two-factor-setup-wizard.tsx` (step 1 calls
    `POST …/totp/enrol` once per visit and shows the QR code and the key in groups of four with Copy; step 2
    is the six-digit field that sends itself, with Back; step 3 shows the codes once with Copy and
    Download and the "I have saved these codes" tick box, and Continue goes to the checked `next` or the
    dashboard). The focus moves to each step's title. `totp-qr-code.tsx` draws the QR code in the browser
    with qrcode as an SVG in a `data:` image (allowed by the CSP; no HTML injected; dark on white in both
    themes). `recovery-codes-list.tsx` (Copy, Download as `zappyo-admin-recovery-codes.txt`) is exported
    for "make new codes" on `/account`. `features/auth/lib/one-time-code.ts` holds the six-digit helpers
    both two-factor screens share, and `components/layout/auth-card.tsx` the centred card. **Plan
    change:** the page lives in its own route group `(enrolment)`, not `(panel)`: the panel layout sends
    an admin without two-factor to this page, so inside it the redirect would loop. P1-AD-08 gives the
    group its own session check (signed in; an admin who already has two-factor is sent on). Tests:
    unit — digits only, key grouping, the download file; component — one enrolment per visit with the QR
    image and grouped key, confirm at six digits with the codes and the focus on the title, wrong code
    keeps step 2, Continue disabled until ticked, Copy with a toast, Download as a text file, Back, Try
    again after a failed start, no session sends to sign-in, an outside `next` ignored; Playwright — a new
    admin enrols (wrong code first), sees 10 codes, cannot continue until ticked, reaches `next`, and the
    new secret works at the next sign-in; Download saves the codes; axe clean in both themes; the page
    joins the security-header checks.

- [x] **P1-AD-08 — Route guards and session provider**
  - **Changed by P1-AD-22 (2026-12-05):** two-factor is optional and off by default (decision 0019). There
    is no `PENDING_ENROLMENT` state to redirect any more.
  - **Do:** Add the three guard layers: request proxy (cookie present), `(panel)` layout (real session from
    the API; redirect to login or to enrolment), `requirePermission()` for pages. Provide the session (name,
    roles, permissions, CSRF token) to client components. Add sign-out.
  - **Where:** `apps/admin/proxy.ts`, `app/(panel)/layout.tsx`, `app/(enrolment)/layout.tsx` (setup: signed
    in, and an admin who already has two-factor is sent on), `services/session.server.ts`,
    `lib/permissions.ts`, `features/auth/`
  - **Depends on:** P1-AD-05 to P1-AD-07; backend session endpoint.
  - **Done when:** every panel URL is unreachable without a valid session; sign-out ends the session and
    clears the cache.
  - **Tests:** end-to-end — signed-out visit redirects to login and returns after sign-in; an admin without
    two-factor only reaches the setup wizard; sign-out blocks the Back button from showing panel data.
  - **Built (2026-12-05):** Layer 1 in `proxy.ts`: a path not in `lib/public-paths.ts` (the sign-in
    screens, `robots.txt`, the health check) without the session cookie (`lib/session-cookie.ts`, the
    API's `__Host-` rule) is redirected to `/login?next=<path>`; the proxy also passes the asked-for path
    to the server in `x-admin-path` (`lib/request-path.ts`, always overwritten, `_rsc` dropped). Layer 2
    in `services/session.server.ts`: `getAdminSession()` asks the API's `GET /v1/admin/auth/session` with
    only the session cookie, once per request (React `cache`); `401` means signed out, any other failure
    throws `SessionCheckError` (the error screen, never a silent sign-out); `requireAdminSession()` sends
    a missing session to `/login`, `PENDING_TOTP` to `/login/two-factor` and `PENDING_ENROLMENT` to
    `/two-factor/setup`, keeping `next`. `app/(panel)/layout.tsx` uses it, gives client components the
    session through `SessionProvider` / `useAdminSession()` (which also hands the API client its CSRF
    token) and has a minimal top bar with the name and Sign out until the shell (P1-AD-12). The
    `(enrolment)` layout lets only a `PENDING_ENROLMENT` session stay and sends a full session on to its
    `next`. `/` moved into `(panel)` (a welcome placeholder until P1-AD-20). Sign-out
    (`SignOutButton`) ends the session on the server (and signs out here even if that fails), clears the
    query cache and the CSRF token, and loads `/login` as a new page; `SessionProvider` reloads any page
    the browser restores from its back-forward cache, so Back always meets the guards. **Plan change:**
    `requirePermission()` is built in P1-AD-11, which lists it with the `/no-access` screen it redirects
    to. A URL with no page renders the plain 404 screen after layer 1 (no panel data). Tests: unit —
    public paths, cookie name, requested path, the session fetch (only the cookie sent; `401` is `null`;
    `503`, bad shape and no answer throw), the step for each session state; component — the provider
    gives the session and the CSRF token, reloads a restored page, refuses use outside the panel;
    sign-out empties the cache and loads `/login`, also when the session had already ended; Playwright —
    a signed-out visit returns to the page (with its query) after sign-in, the dashboard shows the admin,
    an unknown cookie goes to sign-in, a `PENDING_TOTP` session is held at the code step, an admin
    without two-factor only reaches the wizard, an enrolled admin is sent on from the wizard, sign-out
    removes the cookie and ends the server session and Back shows sign-in, not panel data. The
    security-header checks now run signed in (`signInThroughApi()` in the test fixture), and the setup
    wizard's CSP check moved to its own spec. Desktop Chromium only here: Firefox and WebKit are not
    installed in this environment; CI runs them (P1-PL-08).

- [x] **P1-AD-09 — Session expiry handling**
  - **Changed by P1-AD-22 (2026-12-05):** two-factor is optional and off by default (decision 0019). Sign in
    again closes after the password alone when two-factor is off; it never sends to a setup page.
  - **Do:** Add the idle warning dialog with "Stay signed in", and the **Sign in again** dialog that opens on
    `401` on top of the current page so unsaved input survives.
  - **Where:** `features/auth/components/`, `services/api-client.ts`
  - **Depends on:** P1-AD-08
  - **Done when:** an expired session during a form edit lets the user sign in again and save without
    retyping.
  - **Tests:** component — a `401` opens the dialog once even when several requests fail together; after
    re-login the dialog closes and the form values are unchanged.
  - **Built (2026-12-05):** `features/auth/components/session-expiry.tsx` (mounted by the panel layout)
    holds both dialogs. **Sign in again** (`sign-in-again-dialog.tsx`) opens on the API client's
    `UNAUTHENTICATED` signal, once however many requests failed, on top of the page; it has no Close
    button and ignores Esc and outside clicks (new `showClose` option on the shared `DialogContent`). It
    reuses `LoginForm` (email fixed to the signed-out admin, no "Forgot your password?" link) and
    `TwoFactorChallengeForm` (`onVerified`, `onExpired`), then resumes the API client and refetches every
    loaded query; if two-factor was reset meanwhile it loads `/two-factor/setup?next=<page>`. The API
    client now stops sending after `UNAUTHENTICATED` (every request except sign-in, session and sign-out
    fails at once without reaching the API) until `resumeSession()`, and signals `onActivity` for every
    answer but `401`. **The idle warning** (`idle-warning-dialog.tsx`): "You will be signed out in 2
    minutes. Stay signed in?" opens 2 minutes before the idle limit, counted from the last API answer as
    the server counts it; Stay signed in makes one `GET …/auth/session` call; Sign out is there too; if
    nobody answers, the session is checked 5 seconds after it should have ended, and the `401` opens Sign
    in again. **Plan change:** the panel had no way to know the idle limit, which the settings can change,
    so `GET /v1/admin/auth/session` now also returns `idleTimeoutSeconds` (backend change log). Tests:
    unit — the client sends nothing but sign-in after the session ends and resumes after
    `resumeSession()`, activity for every answer but `401`; component — the dialog opens once for several
    failures and cannot be dismissed, the same admin signs in again (email fixed, password, code) and the
    half-filled form keeps its value, an expired code step goes back to the password, a reset two-factor
    goes to setup with the page in `next`, the warning opens 2 minutes before the limit and Stay signed in
    closes it, every API answer restarts the count, the end-of-session check opens Sign in again; the
    shared dialog without its Close button (`packages/ui`). The Playwright suite still passes with the
    dialogs mounted.

- [x] **P1-AD-10 — Forgot and reset password**
  - **Do:** Build `/forgot-password` (always the same neutral answer) and `/reset-password` (new password
    with the shared password rules; expired or used link message).
  - **Where:** `app/(auth)/forgot-password/`, `app/(auth)/reset-password/`, `features/auth/`
  - **Depends on:** P1-AD-05; backend reset endpoints. Sending real email needs the owner's Gmail address and app password;
    development uses a local mail catcher.
  - **Done when:** the full reset loop works in development.
  - **Tests:** component — neutral answer for known and unknown emails; password rule errors; expired link message.
  - **Built (2026-12-05):** `app/(auth)/forgot-password/page.tsx` with `ForgotPasswordForm` (the shared
    `ForgotPasswordBodySchema`; one fixed neutral answer, the screen's own words, for every email) and
    `app/(auth)/reset-password/page.tsx` with `ResetPasswordForm` (the shared `AdminNewPasswordSchema`
    plus "Type it again"; `400 INVALID_TOKEN` or a link without a token shows "This link has expired or
    was already used. Ask for a new one." with a link to `/forgot-password`; success says to sign in, as
    the API sets no session). The same page takes invite links. Calls in `features/auth/api/auth.api.ts`.
    Development has no mail server: the worker logs the email, and the tests read the link from the
    queued `send-email` job (`latestEmailLink()` in the test fixture; `resetSignInLimits()` now also clears
    the `password-reset` counters). Tests: component — the same answer for a known and an unknown email,
    the email checked before sending, the rate-limit message, saving with the token, the length and
    common-password rules, the two passwords must match, the expired-link message, a link without a
    token; Playwright — the full loop (forgot from the sign-in screen, the link from the queued email, a
    new password, the link refused a second time, sign-in with the new password and two-factor), the
    same answer for an unknown email, axe clean in both themes, and both screens join the
    security-header checks.

### Permissions and layout

- [x] **P1-AD-11 — Permission helper**
  - **Do:** Add `useCan`, `<Can>`, `requirePermission` (built on `requireAdminSession()` from P1-AD-08)
    and the `/no-access` screen. Import permission names
    from `@zappyo/validation`; do not retype them.
  - **Where:** `lib/permissions.ts`, `hooks/use-can.ts`, `components/feedback/no-access-state.tsx`,
    `app/(panel)/no-access/page.tsx`
  - **Depends on:** P1-AD-08
  - **Done when:** a page and a button can each be gated with one line.
  - **Tests:** unit — `can()` for single and combined permissions; component — `<Can>` hides and shows.
  - **Built (2026-12-05):** `lib/permissions.ts` — `can(granted, rule)` where a rule is one permission,
    `{ allOf }` or `{ anyOf }`, typed with `PermissionKey` from `@zappyo/validation`;
    `lib/permissions.server.ts` — `requirePermission(rule)` for pages (server-only, so it has its own file:
    `can()` is also used in the browser), built on `requireAdminSession()`, redirects to `/no-access` and
    returns the session; `hooks/use-can.ts` — `useCan(rule)`; `components/permissions/can.tsx` —
    `<Can permission fallback>`; `components/feedback/no-access-state.tsx` and
    `app/(panel)/no-access/page.tsx` ("You do not have access to this page", "Ask a Super Admin if you
    need it.", Go to the dashboard; the panel stays around it). `SessionProvider` moved from
    `features/auth` to `components/providers/` next to the query provider, since `useCan` and every
    feature read it. Tests: unit — `can()` for one, all-of and any-of; `requirePermission` returns the
    session or redirects to `/no-access`; component — `<Can>` shows, hides and shows the fallback; the
    no-access screen; Playwright — a restricted admin sees `/no-access` inside the panel, axe clean in
    both themes, the link goes to the dashboard.

- [x] **P1-AD-12 — Layout shell**
  - **Do:** Build the sidebar (groups and items from `lib/navigation.ts`, filtered by permission, collapsible,
    remembered), the top bar (toggle, breadcrumbs, theme toggle, user menu), the page header component and
    the skip link. Responsive behaviour as in [../ui-ux.md](../ui-ux.md). Dark and light themes.
  - **Where:** `components/layout/`, `lib/navigation.ts`, `lib/routes.ts`
  - **Depends on:** P1-AD-11
  - **Done when:** the shell works at desktop, tablet and phone widths in both themes, with the keyboard alone.
  - **Tests:** unit — navigation filtering removes forbidden items and empty groups; component — active item
    highlight, collapse state is remembered; end-to-end — accessibility scan of the shell passes.
  - **Built (2026-12-05):** `lib/navigation.ts` — the sidebar definition (Dashboard; System: Admin users
    and Roles for now, each later screen adds its item), `visibleNavigation` (drops forbidden items and
    empty groups), `isActiveItem` and `activeItem` (the longest matching item, so a page under an item
    marks it); `lib/routes.ts` — admin users and roles routes. `components/layout/`: `panel-shell.tsx`
    (skip link, sidebar, sticky 56px top bar, `<main id="main" tabindex="-1">`), `panel-sidebar.tsx`
    (248px open, 64px icons, overlay `Drawer` below 1024px), `sidebar-nav.tsx` (filtered by the
    session's permissions, `aria-current`, labels kept for screen readers and as `title` in the icon
    column via a container query), `sidebar-state.tsx` (mode from the width and the saved choice),
    `sidebar-storage.ts` and `sidebar-script.tsx` (the choice is saved as `zappyo:admin-sidebar:v1` and
    put on `<html data-sidebar>` before first paint, like the theme), `sidebar-toggle.tsx`,
    `breadcrumbs.tsx` (the sidebar item, then what a page adds with `<PageBreadcrumbs>`) and
    `page-header.tsx`. `features/theme` gained `ThemeToggle`; `features/auth` gained `UserMenu` (name,
    email, roles, My account, Sign out) and the `useSignOut` hook it shares with `SignOutButton`.
    `packages/ui` gained `Menu` (Radix dropdown menu). The panel's breakpoints `md` 768, `lg` 1024 and
    `xl` 1280 are added to the admin Tailwind theme. The dashboard uses `PageHeader`. Tests: unit —
    navigation filtering, active item; the sidebar script; component — permission filtering, active item
    highlight, open/icons switch remembered and a saved choice over the width, the overlay closes after
    a link, skip link and `<main>`, breadcrumbs, the user menu signs out; ui — `Menu` keyboard;
    Playwright (`tests/shell.spec.ts`) — 1440, 1100, 800 and 360px widths, the saved choice with no
    flash after reload, the overlay and Esc, the skip link and the user menu from the keyboard, the theme
    toggle, no sideways scroll on a phone, axe clean in both themes (with the overlay and the user menu
    open). The guards test signs out through the user menu. The setup wizard's axe test now waits for
    the streamed `<title>` and for the theme colour fade, which made it fail now and then.

### Building blocks

- [x] **P1-AD-13 — Feedback building blocks**
  - **Do:** Build toasts, `ConfirmDialog` (plain and typed confirmation), `EmptyState`, `ErrorState` (with
    retry and request id), and the skeleton components.
  - **Where:** `components/feedback/`
  - **Depends on:** P1-AD-01
  - **Done when:** each component has a documented example on an internal development-only page.
  - **Tests:** component — confirm runs the action only after confirm; typed confirmation enforces the text;
    focus returns to the opener; error state shows the request id.
  - **Plan change (2026-12-05):** the development-only page is `/internal/gallery` inside the panel,
    answering 404 unless `ADMIN_ENABLE_GALLERY=true`, the same way as the website's gallery (P1-FE-05):
    the browser tests run against a production build and must reach it. Production never sets it.
  - **Built (2026-12-05):** `components/feedback/`: `toast-store.ts` — `toast.success(message, { action })`
    (5 s, an optional Undo-style button), `toast.error(error, fallback)` (stays until closed; the API's
    message, or the fallback for anything else; "Details" shows the request id), at most three at once;
    a small store outside React, so save hooks call `toast.success('Category saved')` as in
    conventions.md section 9; `toaster.tsx` — draws them bottom-right in a polite status region and an
    alert region, rendered once in the root layout (it replaces the `ToastProvider` from `packages/ui` in
    the admin app; the setup wizard's Copy now uses it); `confirm-dialog.tsx` — `ConfirmDialog` (an
    `alertdialog`: question, what happens, Cancel and the named action; `tone="danger"`;
    `typedConfirmation`; busy while the action runs and runs it once; shows the API's reason and stays
    open on failure; `trigger`, or `open`/`onOpenChange`/`returnFocusTo` for a dialog opened from a
    menu); `load-error-state.tsx` — `LoadErrorState` (icon, "We could not load …", advice by error code,
    Try again, the request id); `skeletons.tsx` — `LoadingRegion`, `PageHeaderSkeleton`,
    `TableSkeleton`, `FormSkeleton`. `NoAccessState` gained its lock icon. `EmptyState` is the shared one
    from `packages/ui`, which gained an optional `icon`; `ErrorState` gained `icon` and `requestId`;
    `Button` gained the `danger` look ([FE-0014](../../frontend/decisions/FE-0014-danger-button-for-destructive-confirms.md)).
    The gallery: `app/(panel)/internal/gallery/` (`ADMIN_ENABLE_GALLERY`, checked in `lib/env.ts`). Tests:
    component — confirm runs the action only after confirm, Cancel and Esc do nothing, typed confirmation
    enforced and reset, busy and run once, the API's reason on failure then retry, focus returns to the
    opener (also when opened from elsewhere); toasts — success leaves after 5 s, error stays with the
    request id under Details, a non-API error shows the fallback, Undo, at most three; the error state
    shows the request id and retries; skeletons are hidden behind a status line; the gallery is 404
    unless enabled; ui — the danger look, the request id line and icon; Playwright (`tests/gallery.spec.ts`)
    — toasts, focus trapped in the confirm dialog and returned, typed confirmation, a refused action,
    retry, axe clean in both themes with the dialog open.

- [x] **P1-AD-14 — Status badge**
  - **Do:** Build `StatusBadge` with the full mapping table from [../ui-ux.md](../ui-ux.md) for game, build,
    submission and content statuses.
  - **Where:** `components/status-badge/`
  - **Depends on:** P1-AD-01
  - **Done when:** every status value in [../../glossary.md](../../glossary.md) renders with a label and tone.
  - **Tests:** unit — the mapping covers every value exported by `@zappyo/validation`; an unknown value
    falls back to neutral with the raw value as text.
  - **Built (2026-12-05):** `components/status-badge/status-map.ts` — one `Record` per status type from
    `@zappyo/validation` (game, build, submission, content, and admin account, which P1-AD-17 needs; it
    was added to the ui-ux.md table and the glossary), so TypeScript refuses a missing value;
    `statusLook(kind, value)` with the neutral fallback; `status-badge.tsx` — `StatusBadge` (text plus a
    tone dot, a spinner for running work, `solid` for a rejected build) and `ActiveTag`. The tones `info`,
    `success` and `warning` became tokens in `packages/ui` (as FE-0010 planned), with values in the
    design system table. The gallery shows every badge. Tests: unit — each kind covers exactly the values
    `@zappyo/validation` exports, sentence-case labels, unknown values (also `toString`) fall back to
    neutral; component — tone class, spinner, solid, `ActiveTag`; ui — the new tokens match the design
    system and pass AA on `--bg`, `--surf` and `--surf2` in both themes, and `--bg` on `--danger`;
    Playwright — the badges show on the gallery and axe passes in both themes.

- [x] **P1-AD-15 — DataTable and URL table state**
  - **Do:** Build the shared table on TanStack Table: column definitions, toolbar (search, filters, filter
    chips), sortable headers, pagination, row action menu, selection and bulk bar, the four states, mobile
    card layout. Build `useUrlTableState`.
  - **Where:** `components/data-table/`, `hooks/use-url-table-state.ts`
  - **Depends on:** P1-AD-04, P1-AD-13
  - **Done when:** a table can be added to a screen with columns, a query hook and a schema only.
  - **Tests:** unit — URL parsing, defaults, page reset on filter change, invalid values fall back;
    component — the four states, sorting and paging change the URL, bulk bar appears on selection, keyboard
    navigation through rows and menus.
  - **Built (2026-12-05):** `lib/url-table-state.ts` — `parseTableQuery` (each key checked on its own
    with the list schema, so one bad value falls back to its default), `tableQueryToSearch` (defaults
    left out, other keys kept), `checkedValue`, `filterKeysOf`; `hooks/use-url-table-state.ts` —
    `useUrlTableState(schema)` giving `params`, `search`, `sort`, `filters`, `isFiltered` and setters
    (page, page size and sort push a history entry; search and filters replace it; all but paging go back
    to page 1). `components/data-table/`: `DataTable` (TanStack Table v9 `useTable` with
    `rowSelectionFeature`; the four states with `LoadingRegion`/`TableSkeleton`, `LoadErrorState`, two
    empty states — "nothing yet" and "no match" with Clear filters; sortable headers with `aria-sort`;
    sticky header; columns that hide below `lg`/`xl`; stacked cards below 768px, one layout drawn at a
    time), `DataTableToolbar` (search debounced 300 ms, filter selects, chips and Clear all),
    `DataTablePagination` ("1–24 of 312", 24/48/96 rows, Previous and Next), `RowActionsMenu` (the
    `Menu`, destructive actions last in red after a divider), `BulkBar`, and one `ConfirmDialog` for any
    action with `confirm`, which returns focus to the menu or bulk button. Selection belongs to one page
    of one view. `IconButton` in `packages/ui` now takes a `ref`. The page got `scroll-padding-top`
    so focus never hides under the sticky bars. The gallery has a sample games table over a pretend
    endpoint. `test/memory-router.ts` stands in for `next/navigation` in component tests. Tests: unit —
    URL parsing, defaults left out, invalid values fall back, round trip, filter keys; component — the
    four states, sort and paging push the URL, filter and search replace it and reset the page, search
    debounced, chips and Clear all, invalid URL values, bulk bar on selection with confirm, select all
    and selection dropped on another page, the row menu from the keyboard with the destructive action
    last and confirmed, Tab order through rows, phone cards; Playwright (`tests/data-table.spec.ts`) —
    the URL and Back/Forward, the row menu by keyboard and focus return, the bulk bar, phone cards
    without sideways scroll, axe in both themes.

- [x] **P1-AD-16 — Form building blocks**
  - **Do:** Build the form wrapper (React Hook Form + Zod resolver), field components (text, textarea, slug,
    select, multi-select, switch, checkbox, date-time, number, secret), form sections, the sticky action
    bar, `useUnsavedGuard`, server-error mapping to fields, and the stale-update dialog.
  - **Where:** `components/form/`, `components/feedback/stale-update-dialog.tsx`, `hooks/use-unsaved-guard.ts`
  - **Depends on:** P1-AD-13
  - **Done when:** a form can be built from a shared schema with consistent save feedback and guards.
  - **Tests:** component — field errors; Save disabled when clean; server validation errors land on fields;
    unsaved guard asks only when dirty; `409 STALE_UPDATE` opens the dialog; `Ctrl/Cmd + S` saves.
  - **Built (2026-12-05):** `components/form/`: `useAppForm(schema, defaults)` (React Hook Form with
    `zodResolver`, errors after a field is left) and `AppForm` (the save feedback table of
    conventions.md section 3: Save off while clean, "Unsaved changes", "Saving…", the toast and a reset to
    the saved values; `VALIDATION_ERROR` details placed on their fields with focus on the first, the
    `body.` prefix taken off; any other failure in `FormErrorBanner` with the request id; `409
    STALE_UPDATE` opens `StaleUpdateDialog`; `Ctrl/Cmd + S` saves only when there are changes; Cancel asks
    first). Fields: `TextField`, `NumberField` (empty is `null`), `SecretField` (show/hide toggle),
    `TextareaField` (character counter for a recommended length), `SlugField` (follows the title until
    typed in, "Make from the title" goes back, live-page redirect warning), `SelectField`,
    `MultiSelectField` (a checkbox group), `SwitchField`, `CheckboxField`, `DateTimeField` (local time in,
    ISO time out, the admin's time zone shown). `FormSection` and the sticky `FormActionBar`.
    `components/feedback/stale-update-dialog.tsx` cannot be dismissed: copy my changes and reload, or load
    the latest version. `hooks/use-unsaved-guard.ts` asks on closing or reloading the tab and on links
    inside the panel. **Plan change:** the guard takes `isDirty`, not the form, and uses the browser's own
    `confirm` for links, because the App Router has no navigation event to hold a link. The browser's Back
    button cannot be stopped in the App Router, so it is not guarded. `apps/admin` now depends on
    `@zappyo/utilities` (`createSlug`). `Input`, `Textarea` and `Select` in `packages/ui` take a `ref`.
    The gallery has a sample game form with a choice of pretend server answers. Tests: unit — server
    errors on fields (nested, unknown paths ignored), readable values and the copied text, local and ISO
    time round trip, the guard (asks only when dirty, links to other sites and new tabs left alone,
    `beforeunload` until released); component — Save off when clean, a field error after leaving the
    field tied by `aria-describedby`, save and reset, server field errors, the error banner with the
    request id, the stale-update dialog (Escape does nothing, load latest, copy changes), `Ctrl/Cmd + S`
    only when dirty, Cancel asks only when dirty, the slug, the switch, the counter; Playwright
    (`tests/form.spec.ts`) — `Ctrl + S` saves, field and server errors, the banner, the stale-update
    dialog, the guard on a sidebar link (refuse and accept), axe on the form and the dialog in both themes.

### First screens

- [x] **P1-AD-17 — Admin users**
  - **Do:** Build the admin users table and the create/edit form (name, email, roles). Actions with confirm:
    disable, enable, reset two-factor, sign out all sessions, send password reset. Show the safety rules
    (cannot disable self or the last Super Admin).
  - **Where:** `features/admin-users/`, `app/(panel)/system/admin-users/`
  - **Depends on:** P1-AD-15, P1-AD-16; backend admin-users endpoints.
  - **Done when:** a Super Admin can invite a new admin who can then sign in and enrol two-factor.
  - **Tests:** component — four states, gated actions, safety-rule messages; end-to-end — create an admin,
    sign in as them, enrol two-factor.
  - **Built (2026-12-05):** `features/admin-users/`: `admin-users.api.ts` and `admin-users.queries.ts`
    (list, one, create, update, the one-click actions, every role for the picker; a save puts the account
    in the cache and marks the lists old), `lib/admin-user-actions.ts` (which actions an account offers,
    with their questions and toasts: a new invite for an invited admin; a reset link and "Sign out
    everywhere" for an active one; "Reset two-factor" only when it is on; Disable or Enable; nothing on
    your own account), `AdminUsersScreen` with `AdminUsersTable` and `admin-users.columns.tsx` (name and
    email, status, roles, two-factor, last sign-in; search and the status filter in the URL; Open and
    Disable/Enable in the row menu; an invite button in the empty state), `AdminUserForm` (one form for invite and edit on `CreateAdminUserBodySchema`; the email
    is read-only once invited; edit sends name, roles and the `updatedAt` it loaded, and "Load the latest
    version" fetches it again; a taken email (`409 ALREADY_EXISTS`) lands on the email field),
    `AdminUserActions` (each action behind `ConfirmDialog`; a refusal such as `LAST_SUPER_ADMIN` shows in
    the dialog; your own account points to My account), `NewAdminUserScreen` and `EditAdminUserScreen` in
    `admin-user-form-screen.tsx` (loading, not found, load error, the form). Test samples are in
    `test/admin-users-samples.tsx`. The standard feature file set now lists the optional `lib/` folder
    (pure helpers), which the auth feature already had. Pages `app/(panel)/system/admin-users/`, `new/` and
    `[adminUserId]/`, each behind `requirePermission('admin-users.manage')`. **Plan changes:** "sign out
    all sessions" and "send password reset" needed two API routes, added as backend P1-BE-25; "enrol
    two-factor" is now "turn two-factor on from My account" (P1-AD-22). **Fixed on the way:** the
    `DataTable` frame used `overflow-hidden`, which made it the sticky header's scroll box, so the header
    sat over the first row; it now uses `overflow-clip`. Tests: unit — the actions each account offers;
    component — the table's four states, search and filter from the URL, no Disable on your own row, a
    refusal shown in the dialog and then success; the edit screen's loading, not found and error states,
    saving with the loaded and then the saved `updatedAt`, the stale-update dialog, the actions with their
    toast, the last-Super-Admin message, your own account; the invite form's checks, the invite and the
    move to the new admin, a taken email on its field; Playwright (`tests/admin-users.spec.ts`) — invite,
    set the password from the queued email, sign in, turn two-factor on, the Super Admin sees it; reset
    link, Disable and Enable; your own account; axe on both screens and a dialog in both themes; no access
    without the permission. `tests/data-table.spec.ts` checks the sticky header never covers a row.

- [x] **P1-AD-18 — Roles**
  - **Do:** Build the roles table and the role editor with the permission matrix grouped by area. Built-in
    roles are marked. Prevent granting a permission the editor lacks.
  - **Where:** `features/admin-users/` (roles sub-folder), `app/(panel)/system/roles/`
  - **Depends on:** P1-AD-17; backend roles and permissions endpoints.
  - **Done when:** a custom role can be created and assigned, and the sidebar of a user with that role changes.
  - **Tests:** component — matrix renders every permission from the shared list; unavailable permissions are
    disabled; end-to-end — custom role with one permission sees one sidebar item.
  - **Built (2026-12-05):** `features/admin-users/roles/` with the standard file set: `roles.api.ts` and
    `roles.queries.ts` (a page for the table; every role in one page of 100 for the picker and the editor,
    since the API has no "one role" route and roles are few; any change reloads every role list),
    `lib/permission-groups.ts` (the shared `PERMISSIONS` grouped by area in their order;
    `lockedPermissions` — what the editor does not hold), `lib/role-rules.ts` (the Super Admin role is
    locked; the delete question names how many admins hold the role), `PermissionMatrix` and
    `PermissionMatrixField` (one fieldset per area with "n of m"; each permission shows its description and
    key; locked permissions are greyed out with a note tied by `aria-describedby`; the saved list keeps the
    shared order), `RolesScreen`, `RolesTable` and `roles.columns.tsx` (name, description, Built-in tag,
    permission and admin counts; Delete in the row menu for custom roles only), `RoleForm` (one form on
    `CreateRoleBodySchema`; edit sends the loaded `updatedAt`; a taken name lands on the name field),
    `NewRoleScreen` and `EditRoleScreen` (loading, not found, load error; Delete role for custom roles;
    the Super Admin role shows the full matrix without a form). `listRoles` and the role picker hook moved
    here from the admin users files. `conflictAsFieldError` moved to `components/form` for both forms.
    Pages `app/(panel)/system/roles/`, `new/`, `[roleId]/`. **Plan change:** the matrix is built from the
    shared list in `packages/validation`, not from `GET /v1/admin/permissions`, so it needs no request.
    Tests: unit — groups hold every permission once in order, locked permissions; component — the matrix
    shows every permission by area with counts, ticks in shared order, locks with the note, read-only;
    the table's states, Built-in tag, counts, Delete only for custom roles with a `ROLE_IN_USE` refusal
    then success; the editor's states, saving with the loaded `updatedAt`, locked permissions, the Super
    Admin role, delete and back to the list, no delete for built-in roles, the create form's checks and a
    taken name; Playwright (`tests/roles.spec.ts`) — a role with only `dashboard.view` given to an admin
    shows one sidebar item, adding `admin-users.manage` shows three after a reload, a held role cannot be
    deleted; an unheld one can, a built-in one cannot; the Super Admin role is read-only; axe on the list
    and the editor in both themes.

- [x] **P1-AD-19 — My account**
  - **Do:** Build `/account`: change name, change password, list own sessions and sign out the others, and
    make new recovery codes. The two-factor section (on, off, set up on a new phone) is already built by
    P1-AD-22; add the rest around it.
  - **Where:** `features/auth/` (account), `app/(panel)/account/`
  - **Depends on:** P1-AD-16; backend account endpoints.
  - **Done when:** changing the password signs out the other sessions.
  - **Tests:** component — password rule errors, current-password check message; end-to-end — second
    browser session is ended after a password change.
  - **Built (2026-12-05):** `/account` now has four cards (`AccountSection`): **Your name**
    (`AccountNameForm`, the form building blocks on the shared `UpdateMyProfileBodySchema`; after saving the
    panel reads the session again with `router.refresh()` so the account menu shows the new name),
    **Password** (`ChangePasswordForm`: current, new and again; the shared rules plus "different from the
    current one" and "the same twice"; a wrong current password lands on its field; after the change the
    panel reads the session again for the new CSRF token, because the API gave this session a new token),
    **Two-factor sign-in** (P1-AD-22, now with **Make new recovery codes**: `NewRecoveryCodesDialog` asks
    for the password and shows the ten codes once) and **Where you are signed in** (`MySessionsList`: this
    device first, then by last use; the browser named from the user agent by `lib/describe-device.ts`;
    Sign out per session; **Sign out other sessions** after a confirm). **Plan change:** the API had no
    route for changing one's own name or ending all other sessions, so P1-BE-26 added
    `PATCH /auth/profile` and `POST /auth/sessions/end-others`. Tests: unit — the browser and system names,
    unknown agents; component (`account.test.tsx`, `two-factor-settings.test.tsx`) — the password rules on
    their fields and nothing sent, the wrong current password on its field with focus, too many attempts,
    success empties the form and says the others are signed out; the name saved trimmed with a session
    reload, an empty name refused; sessions in order with names, signing out one and all others, a failed
    sign-out, a load error with retry; new recovery codes not offered while two-factor is off, a wrong
    password, the ten codes then the count reloaded; Playwright (`tests/account.spec.ts`) — a password
    change signs out a second browser and this one stays signed in and can still save; "Sign out other
    sessions" signs out a second browser; a new name shows in the account menu at once; axe in both themes.

- [x] **P1-AD-20 — Welcome dashboard**
  - **Do:** Build the Phase 1 dashboard: greeting, the signed-in admin's roles, and shortcut cards to the
    sections they may open. No invented numbers. The real dashboard comes in Phase 7.
  - **Where:** `features/dashboard/`, `app/(panel)/page.tsx`
  - **Depends on:** P1-AD-12
  - **Done when:** each role sees only shortcuts it can use.
  - **Tests:** component — shortcuts follow permissions.
  - **Built (2026-12-05):** `features/dashboard/` with `WelcomeScreen` (a server component: "Welcome,
    name", the roles in a sentence, and a "Where to go" grid of shortcut cards) and `lib/shortcuts.ts`
    (`shortcutsFor`: the sidebar's own list and permissions, without the dashboard, then My account). Each
    sidebar item now has a one-line `description` for its card, so every new section gets a shortcut with
    no extra work. **Plan change:** `/` is where every admin lands after signing in and in Phase 1 it shows
    nothing but the greeting and the shortcuts their permissions allow, so it opens for every signed-in
    admin; the numbers that come from Phase 2 need `dashboard.view`. Sending an admin without it to
    `/no-access` would loop, as that page links back to the dashboard. Tests: unit — every section for full
    permissions, the sidebar's rules, My account always, a description on each card; component — the
    greeting and role, the shortcuts of an admin manager and of an admin without that permission, no digits
    on the page, the role sentence for one, several and no roles; Playwright (`tests/dashboard.spec.ts`) — a
    Super Admin sees three shortcuts that open Roles and My account, an Analytics Viewer sees only My
    account, axe in both themes.

- [x] **P1-AD-22 — Optional two-factor on My account (owner change, 2026-12-05)**
  - **Do:** Make two-factor optional and off by default ([decision 0019](../../decisions/0019-optional-admin-two-factor.md)):
    sign-in with email and password alone; turn two-factor on, move it to a new phone, or turn it off (with
    the password) from My account. Remove the forced setup page.
  - **Where:** `features/auth/` (`two-factor-settings.tsx`, `turn-off-two-factor-dialog.tsx`, the wizard,
    the login form, Sign in again), `app/(panel)/account/`, `services/session.server.ts`, `lib/routes.ts`.
  - **Depends on:** P1-BE-24; P1-AD-07, P1-AD-13, P1-AD-14.
  - **Done when:** a new admin signs in with the password alone; once they turn two-factor on, sign-in asks
    for the code; once they turn it off, it does not.
  - **Tests:** component — the section shows Off with "Turn on two-factor", On with since-when and the
    recovery codes left, the empty-codes message and a retry on a load error; the turn-off dialog refuses an
    empty password without sending, keeps a wrong one open with "That password is not correct.", turns it
    off with the right one, and Cancel changes nothing; the wizard's Done goes back to My account with a
    toast; the login form opens `next` (or the dashboard) after `SIGNED_IN`; Sign in again closes after the
    password alone. Playwright — turn on from My account (wrong code refused, codes once, Done after the
    tick box), then the next sign-in asks for the code; download the codes; turn off with the password, then
    the password alone signs in; a password-only sign-in lands on `next` or the dashboard; a session waiting
    for the code reaches only `/login/two-factor`; `/two-factor/setup` is a 404; axe on My account, the
    dialog and the wizard in both themes; both pages join the security-header checks.
  - **Built (2026-12-05):** as above. `TwoFactorSettings` reads `GET /auth/totp` with
    `useTwoFactorStatus` and shows On/Off with the new `twoFactor` look of `StatusBadge`;
    `TurnOffTwoFactorDialog` uses `useDisableTwoFactor`, which refreshes the status. The wizard has no
    `next` any more: Cancel and Done go to `/account`, Done shows "Two-factor is on.", and it no longer
    handles an ended session itself (Sign in again does). `routes.twoFactorSetup` became
    `routes.accountTwoFactor`. P1-AD-19 added the other sections of `/account`. Test admins
    (`createTestAdmin`) now start with two-factor off, like real ones; `twoFactor: true` turns it on.

### End-to-end

- [x] **P1-AD-21 — Phase 1 end-to-end suite**
  - **Do:** Add the Playwright fixtures (sign in as a seeded role with a generated two-factor code) and the
    tests: spec scenario 1 (admin logs in), guard redirects, the first version of the role matrix for the
    Phase 1 routes, headers check, accessibility scan of every Phase 1 screen in both themes.
  - **Where:** `tests/e2e/admin/`, `tests/e2e/fixtures/`
  - **Depends on:** all steps above; root platform step for the end-to-end environment.
  - **Done when:** the suite passes in CI on Chromium, and on Firefox and WebKit on the main branch.
  - **Tests:** this step is the tests.
  - **Built (2026-12-05):** `tests/support/fixtures.ts` — a Playwright `test` with the `signInAs({ roles,
    twoFactor })` fixture (a new admin with seeded built-in roles, signed in through the real API; with
    two-factor on, the code is made from its secret), plus `waitForSettledPage`, `setTheme`, `THEMES` and
    `axeViolations`. `tests/role-matrix.spec.ts` — one test per built-in role (eight, each with two-factor
    on): the sidebar items, every Phase 1 panel route (allowed: the screen loads; forbidden: `/no-access`)
    and the admin API reads behind the same permissions (`200` or `403`), from a hand-written table so a
    wrong permission in the code fails; and a signed-out browser is sent to sign-in from every route while
    the API answers `401`. `tests/accessibility.spec.ts` — axe on every Phase 1 screen in both themes with
    its data loaded: eleven panel screens (the 404 page among them), the three signed-out screens and the
    two-factor step. `tests/scenario-1-admin-logs-in.spec.ts` — spec scenario 1 as one journey: a protected
    URL, a wrong password, the password, a wrong code, the right code, back on the page asked for.
    `tests/security-headers.spec.ts` now checks every Phase 1 panel route too. The full suite is 94 tests
    and passes on Desktop Chromium. **Plan change:** the tests stay in `apps/admin/tests/` and the fixtures
    in `apps/admin/tests/support/`, as [../testing.md](../testing.md) section 2 already says
    (`tests/e2e/` at the root is for journeys that cross to the public site, P1-PL-10). Firefox and WebKit
    are not installed in this environment, so the suite has not run on them yet: they run in CI on the main
    branch from P1-PL-08, which also keeps the "pass in CI" box below open. Update (P1-PL-11): they now
    run there and pass, after the test fixes listed in the change log.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Env validation, API client, query defaults, permission helpers, navigation filtering, URL table state, status mapping | Vitest |
| Integration | Login, two-factor, guards, admin users and roles against the real API (through the end-to-end environment) | Playwright |
| End-to-end | Scenario 1, guard redirects, role matrix for Phase 1 routes, security headers, accessibility | Playwright |
| Manual checks | Shell and building blocks in both themes at three widths; keyboard-only pass; screen-reader spot check of login and one table | — |

## Definition of done

- [x] All steps ticked (2026-12-05).
- [x] All tests listed above pass in CI (2026-12-05): unit and component tests in the checks job; the
  94 browser tests on Desktop Chromium for every change, and on Firefox and WebKit on `main` (P1-PL-08).
  Running them on Firefox and WebKit first found test problems, fixed in P1-PL-11 (change log).
- [x] Lint and type-check pass (`pnpm check`).
- [x] kyp docs updated: [../folder-structure.md](../folder-structure.md), [../screens.md](../screens.md),
      [../security.md](../security.md) (final CSP values), [../README.md](../README.md) current-state line.

## Docs to update when this plan is finished

- [../README.md](../README.md) — current state.
- [../security.md](../security.md) — the exact content security policy that shipped.
- [../decisions/README.md](../decisions/README.md) — statuses of AD-0002, AD-0003, AD-0004, AD-0007 after owner review.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P1-AD-10 (real email only) | The owner's Gmail address and app password (Gmail is the chosen SMTP server). Development and tests use a local mail catcher. | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: AD-0007 (TanStack Query) accepted, so P1-AD-04 is no longer blocked; Gmail is the SMTP server. |
| 2026-12-05 | Definition of done complete: the suite passes on Chromium, Firefox and WebKit in CI. Fixed in the tests for the other browsers (P1-PL-11): axe on Firefox goes through `tests/support/axe.ts`, which removes ARIA element reflection first because reading it crashes Playwright's Firefox 159; typing waits for hydration (`waitForHydration`); admin searches wait for their results (`searchAdminUsers`); the framing check and the sticky-header scroll no longer assume Chromium. **Phase 1 admin panel is done.** |
| 2026-12-05 | P1-AD-21 done: the `signInAs` fixture, the Phase 1 role matrix (eight built-in roles, routes and API reads), axe on every Phase 1 screen in both themes, scenario 1 as one journey, and the headers check on every panel route. Every admin step is ticked; CI and Firefox/WebKit wait for P1-PL-08. |
| 2026-12-05 | P1-AD-20 done: the welcome dashboard with the roles and a shortcut per allowed section (from the sidebar list). `/` opens for every signed-in admin in Phase 1; its numbers will need `dashboard.view`. |
| 2026-12-05 | P1-AD-19 done: My account has the name, password, two-factor (now with new recovery codes) and signed-in sessions. Needed P1-BE-26 (`PATCH auth/profile`, `POST auth/sessions/end-others`). |
| 2026-12-05 | P1-AD-18 done: the roles list, the role editor with the permission matrix (locked where the editor lacks the permission), and deleting custom roles. The matrix uses the shared list, not `GET /permissions`. |
| 2026-12-05 | P1-AD-17 done: the admin users table, invite and edit form, and the account actions. Two API routes added as P1-BE-25. `DataTable` fix: the sticky header no longer covers the first row (`overflow-clip`). |
| 2026-12-05 | P1-AD-16 done: `AppForm`, `useAppForm`, the ten field components, the stale-update dialog and `useUnsavedGuard`; the guard takes `isDirty` and does not cover the Back button. |
| 2026-12-05 | P1-AD-22 done (owner change): two-factor is optional and off by default, turned on and off on My account ([0019](../../decisions/0019-optional-admin-two-factor.md)). The forced setup page and the `(enrolment)` group are gone; P1-AD-19 now builds the rest of `/account` around the two-factor section. |
| 2026-12-05 | P1-AD-15 done: `DataTable` on TanStack Table v9 and `useUrlTableState`; sample table on the gallery. |
| 2026-12-05 | P1-AD-14 done: `StatusBadge` and `ActiveTag`; the `info`, `success` and `warning` tokens; admin account statuses added to the table. |
| 2026-12-05 | P1-AD-13 done: toasts, `ConfirmDialog`, `LoadErrorState`, skeletons and the development-only gallery (`ADMIN_ENABLE_GALLERY`). FE-0014 adds the `danger` button. |
| 2026-12-05 | P1-AD-12 done: the layout shell (sidebar, top bar, breadcrumbs, page header, theme toggle, user menu, skip link). `Menu` added to `packages/ui`. |
| 2026-12-05 | P1-AD-11 done: `can`, `useCan`, `<Can>`, `requirePermission` (in `lib/permissions.server.ts`) and `/no-access`. |
| 2026-12-05 | P1-AD-10 done: forgot and reset password. The browser test follows the link from the queued email job. |
| 2026-12-05 | P1-AD-09 done: the idle warning and the Sign in again dialog. The session answer now carries `idleTimeoutSeconds`. |
| 2026-12-05 | P1-AD-08 done: the guards, the session provider and sign-out. `requirePermission()` moves to P1-AD-11 with its `/no-access` screen. |
| 2026-12-05 | P1-AD-07 done: the two-factor setup wizard. It lives in the `(enrolment)` route group so the panel guard cannot loop; qrcode installed. |
| 2026-12-05 | P1-AD-06 done: the two-factor challenge. Verify now answers `200` with the recovery codes left. |
| 2026-12-05 | P1-AD-05 done: the sign-in screen. No separate "account disabled" message: the API answers it like a wrong password. |
| 2026-12-05 | P1-AD-04 done: TanStack Query with the admin defaults. |
| 2026-12-05 | P1-AD-03 done: the typed API client. (Its docs landed in the commit after the code.) |
| 2026-12-05 | P1-AD-02 done: enforced nonce CSP, noindex everywhere, robots.txt. Admin browser tests live in `apps/admin/tests/`. |
| 2026-12-05 | P1-AD-01 done: the admin app skeleton. The `/api` rewrite is behind `ADMIN_API_REWRITE` so production builds never forward. |
