# Security

The threats Zappyo faces and the protections we build. This is the project-wide view. Each area adds its own
detail: [backend/security.md](./backend/security.md), [frontend/security.md](./frontend/security.md),
[adminpanel/security.md](./adminpanel/security.md).

> **Status:** target design. Each protection is built in the phase named in the plans and is only "in
> place" once its tests pass.

## 1. The mindset

1. **Every uploaded game is hostile until proven otherwise — and still untrusted after that.** A clean
   malware scan does not make a game safe. Isolation is what keeps us safe.
2. **Defence in layers.** No single protection is relied on alone. Sandbox *and* separate origin *and*
   headers *and* validation.
3. **Least privilege.** Every person, process and credential gets only the access it needs.
4. **Validate everything that crosses a boundary.** Requests, uploads, job payloads, `postMessage` events,
   environment variables.
5. **Fail closed.** If a check cannot run (scanner down, permission unknown), the answer is "no".

## 2. What we protect

| Asset | Why it matters |
|---|---|
| Admin accounts and sessions | Full control of the platform |
| Visitors' browsers | A malicious game or ad must not harm our visitors |
| Player accounts and personal data | Privacy and trust |
| The game catalogue and its files | The product itself; games live only in our storage |
| Ad provider accounts and credentials | Revenue; a policy violation can get the account banned |
| Search reputation | Spam or malware on our domain damages ranking |
| The server and its data stores | Everything runs on them |

## 3. Who might attack

| Actor | What they want |
|---|---|
| A malicious game uploader or submitter | Run code against our visitors or admins, steal sessions, mine, phish, redirect |
| An anonymous internet attacker | Break in, deface, steal data, abuse forms, knock the site offline |
| A bot or spammer | Flood forms, fake plays and ad clicks, scrape |
| A compromised or careless admin account | Do damage from inside |
| A compromised third-party script or dependency | Run inside our pages or build |

## 4. Threat model

### 4.1 Uploaded and external games

| Threat | Protection |
|---|---|
| Game script reads our cookies or calls our API as the visitor | Each game has its own origin, `{gameKey}.zappyo.games` ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)); our cookies are `__Host-` (host-only) and HTTP-only, so a game can neither read nor overwrite them; a request a game sends to our hosts is refused by the exact `Origin` check and the CSRF token ([decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md)) |
| Game abuses sharing the `zappyo.games` site: reads cookies that ad or consent scripts set for the whole domain, or floods the visitor with cookies for `zappyo.games` | Zappyo never sets a cookie with a `Domain` attribute and reads only its own cookie names; games are reviewed before publishing and can be disabled at once. A known, permanent risk: with one-label game hosts no Public Suffix List entry is possible (decisions 0016 and 0039) |
| One game reads another game's saved data | One subdomain per game, so one origin per game |
| Game navigates the whole page away (phishing) | Iframe `sandbox` without top-navigation permission; popups and downloads restricted |
| Game uses camera, microphone, location, payments | Restrictive `Permissions-Policy` and iframe `allow` list; a capability is granted per game only when configured |
| Game loads or sends data to unknown servers | Per-game Content Security Policy with an external network allowlist |
| Game sends fake messages to the page | Every `postMessage` is checked: origin, source window, schema, session id, and whether the game has that capability |
| Game tricks the page into giving it secrets | The page never sends tokens or personal data to a game — there is nothing to steal |
| Draft or unreviewed build is reachable by guessing a URL | Preview hosts need a short-lived signed token; unpublished builds are not served on public game hosts |
| A published game turns out to be bad | Emergency disable switch per game takes effect immediately |
| External iframe game changes after approval | Allowed-domain list, HTTPS only, sandboxed iframe, periodic availability check, the same emergency disable |

### 4.2 The upload pipeline

| Threat | Protection |
|---|---|
| ZIP entry escapes the target folder (`../../etc/…`) | Every entry path is normalised and rejected if it leaves the build folder |
| ZIP bomb | Limits on total extracted size, file count, single-file size and compression ratio, checked while streaming |
| Symlinks, device files, absolute paths | Rejected |
| Malware | ClamAV scan in the worker, plus our own checks for suspicious scripts |
| Server-side code in the archive (PHP, shell scripts…) | Never executed: builds are stored as static files only. Disallowed file types are rejected |
| Huge upload exhausts the API | Files go straight to storage through signed multipart URLs with size limits; the API only handles metadata |
| Someone uploads without permission | Upload sessions are created only for a logged-in admin with `builds.upload`, or a rate-limited submission flow; signed URLs are short-lived and scoped to one key |
| File is swapped after scanning | Checksums recorded at upload and verified before extraction; processed builds are immutable |
| Half-processed files left around | Processing writes to a temporary location and cleans up on failure; a scheduled job removes leftovers |

### 4.3 The public website and API

| Threat | Protection |
|---|---|
| Cross-site scripting (XSS) | React escaping by default; all rich text sanitised on save and on render; strict Content Security Policy; no inline scripts from CMS content |
| Cross-site request forgery (CSRF) | Exact `Origin` check and a CSRF token on every state-changing request. `SameSite` cookies help against other sites but are **not** counted on, because game hosts are the same site |
| SQL injection | Prisma parameterised queries only; no string-built SQL |
| Brute-force login, credential stuffing | Rate limits per IP and per account, growing delays, lockout (logged at `warn` and in the audit log; no email is sent, see 9.6 F4) |
| Form spam (contact, submission, report, player registration) | Rate limits, bot protection (Cloudflare Turnstile, [decision 0029](./decisions/0029-cloudflare-turnstile-for-public-forms.md); the API checks registration from P6-PL-03 and each Phase 6 form as it is built), email verification for submissions |
| Scraping and denial of service | Cloudflare in front of every domain; rate limits; pagination with a maximum page size; request timeouts |
| Draft or hidden content leaks | Public endpoints return published data only and answer `404` for everything else |
| Data leaks through error messages | One error handler; public responses never include stack traces, SQL or paths |
| Fake plays to push a game up "trending" | Bot filtering and rate limits on analytics events; trending uses deduplicated activity |
| Open redirects | Redirect targets are validated; admin-managed redirects only |

### 4.4 The admin panel

| Threat | Protection |
|---|---|
| Stolen admin password | argon2id hashing, rate limit and lockout; optional TOTP two-factor that each admin turns on from My account ([0019](./decisions/0019-optional-admin-two-factor.md)). An account without it relies on its password: an accepted risk, and Super Admins are advised to turn it on |
| Stolen admin session | HTTP-only, Secure, host-only cookie; session expiry and idle timeout; logout everywhere (no new-login alert is built, see 9.6 F4) |
| Admin does something they should not | Fine-grained permissions checked on the server for every route; the UI hiding a button is never the protection |
| Nobody knows who did what | Audit log of every sensitive action with who, what, when, before and after |
| Admin previews a malicious game | Preview runs on the game domain in a sandboxed iframe; the admin cookie is host-only, so the game never sees it, and any request the game sends to the admin site is refused by the `Origin` check and the CSRF token |
| Malicious HTML in a submission or contact message | Shown as plain text or sanitised; never rendered raw |
| Arbitrary script injected through CMS or ad settings | No free-form script fields; ads only through reviewed provider adapters with validated ids |
| The admin panel is found by search engines or attackers | `noindex`; separate host; can be placed behind Cloudflare Access or an IP allowlist |

### 4.5 Infrastructure and supply chain

| Threat | Protection |
|---|---|
| Secrets leak through the repository | Secrets only in environment variables; `.env` files ignored by Git; secret scanning in CI |
| Database, Redis or Garage reachable from the internet | They listen on the private Docker network only |
| Vulnerable dependency | Dependency audit in CI; pinned versions; regular updates |
| Server compromise or data loss | Minimal open ports, SSH keys only, automatic security updates, tested backups of PostgreSQL and Garage (decision 0033: dumps encrypted with age to public keys only, the private key never on the server; a backup key without the quarantine bucket; restore proved by `pnpm backup:check`). The setup script (`infrastructure/production/setup-server.sh`, decision 0032) sets the first three: ufw and Docker's `DOCKER-USER` chain let only Cloudflare reach 80 and 443, SSH takes keys only and no root login. The deploy key can run Docker, so it is a production secret (a GitHub secret), and the workflow checks the server's pinned host key |
| Provider credentials stolen from the database | Sensitive settings encrypted at rest with a key that is not in the database |
| Container escape | Containers run as non-root users with read-only file systems where possible |

## 5. Protections by layer

### Browser and headers

| Header | Main site | Admin site | Game hosts |
|---|---|---|---|
| `Strict-Transport-Security` | Yes | Yes | Yes |
| `Content-Security-Policy` | Strict; allows the game domain in `frame-src` and approved ad and consent providers | Stricter; no third-party scripts, no ads | Per-game policy with its network allowlist |
| `X-Content-Type-Options: nosniff` | Yes | Yes | Yes |
| `Referrer-Policy` | `strict-origin-when-cross-origin`; `no-referrer` on the token pages | `strict-origin-when-cross-origin` (with `no-referrer` browsers send `Origin: null` on the panel's own writes, which the exact `Origin` check refuses) | `no-referrer` |
| `Permissions-Policy` | Restrictive | Restrictive | Restrictive; widened per game only when configured |
| `X-Frame-Options` / `frame-ancestors` | Cannot be framed by others | Cannot be framed | May be framed only by our site (and admin preview) |
| `X-Robots-Tag` | — | `noindex, nofollow` | `noindex` |
| `Origin-Agent-Cluster: ?1` | Yes | Yes | — |
| `Cross-Origin-Opener-Policy` / `Embedder-Policy` | Only on the game page of a game with cross-origin isolation on (`same-origin`, `require-corp`); no other page | Not set | Only for games that need cross-origin isolation, as a per-game option |

Cross-origin isolation can break ads and embeds, so it is a per-game runtime option, never a global setting.
The game page of such a game is isolated too, shows no ads and loads nothing from other sites that does not
allow it; arriving on it and leaving it are full page loads. The isolated game's HTML document is served
with `Cross-Origin-Resource-Policy: cross-origin` so that page may frame it (still only the website, by
`frame-ancestors`), and media files with `same-site`. Verified with a threaded test game in every browser
engine the website supports ([FE-0035](./frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md)).

### Sessions and passwords

- Passwords hashed with argon2id.
- Session id in an HTTP-only, Secure, SameSite=Lax, host-only cookie. The server stores the session; the
  cookie holds only a random id.
- Separate cookies, tables and sites for admins and players.
- Sign-up, login and forgot-password never tell whether an email has an account
  ([BE-0020](./backend/decisions/BE-0020-player-account-rules.md)).
- Optional TOTP for admins, with recovery codes: off by default, turned on and off on My account
  ([0019](./decisions/0019-optional-admin-two-factor.md)).
- Details: [backend/auth-and-permissions.md](./backend/auth-and-permissions.md).

### Data

- Collect the minimum personal data. Anonymous play needs none.
- Analytics is first-party and privacy-conscious; IP addresses are not stored raw.
- Data retention periods are defined per table and enforced by a scheduled job.
- Consent is collected before non-essential cookies, optional analytics or personalised ads.

### Logs and monitoring

- Logs are structured JSON (Pino). The API's logger redacts passwords, tokens, cookies, `authorization` and
  the other keys in its `REDACTED_KEYS`; a unit test keeps that list inside the error-tracking scrubber's.
- **Error tracking is hosted Sentry, errors only** ([decision 0031](./decisions/0031-phase-8-production-rules.md)
  section 5, [BE-0040](./backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)). Only
  `@zappyo/monitoring` imports Sentry (an ESLint rule). Its scrubber runs on every event, server and browser:
  no cookies, no `authorization` or any header off a short list, no query strings, no request bodies, no
  user, no breadcrumbs, no local variables; email and IP addresses in text become `[email]` and `[ip]`.
  No tracing and no replay. Without `SENTRY_DSN` nothing is sent.
- The website's browser SDK loads only after analytics consent, and Sentry's ingest host is in a
  `connect-src` only while a DSN is set
  ([FE-0032](./frontend/decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md)).
- Content Security Policy violations go to our own `POST /v1/security/csp-reports`, never to a third party;
  the API keeps only the directive, the blocked host and the page path
  ([BE-0041](./backend/decisions/BE-0041-operations-health-check-and-csp-reports.md)).
- The website's policy is enforced, not report-only, since P8-FE-07; its built client bundle is scanned in
  CI for secrets, server-only code and source maps; the bot-check widget is the one third party a page loads
  before consent, and only on the pages with a protected form
  ([FE-0034](./frontend/decisions/FE-0034-enforced-content-security-policy.md)).
- Alerts (queues, failed jobs and builds, disk, backups, certificate, ClamAV signatures) come from the
  worker's `check-operations-health` job through Sentry; see [deployment.md](./deployment.md) section 10.

## 6. Privacy and compliance notes

- A Google-certified consent tool is required before serving ads to EU and UK visitors. Zappyo's is
  Cookiebot ([FE-0036](./frontend/decisions/FE-0036-cookiebot-consent-adapter.md)); its hosts are in the
  policy only while it is chosen.
- Child-directed content must not get personalised ads; games carry a content classification to support this.
- `ads.txt` is managed from the admin panel.
- The policy pages (Privacy, Terms, Cookies and the rest) are written by the team, at the owner's request
  (2026-12-05 and 2026-12-19): complete texts in plain English, written after reviewing what comparable game
  sites' legal pages cover and checked against the code (P8-BE-19; one file per page in
  `packages/database/src/seed/policy-texts/`). Facts only the owner knows (legal name, address, country,
  contact email, minimum age for accounts, governing law and courts, hosting provider, EU and UK
  representative, copyright agent) are `[OWNER: …]` placeholders an admin fills in before publishing.
  The texts must change when the code does: a new cookie, a new kind of personal data, a new provider (an
  ad network when ads start) or a new retention period means editing the cookie and privacy policies.
- **A professional legal review is required before launch.** The owner asked the team to decide
  (2026-12-05). A lawyer reviews the pages with legal weight — Privacy Policy, Cookie Policy, Terms of Use,
  Developer Terms, Submission Guidelines, and Copyright and Takedown — and the rule for what may run before
  consent in each region. Why: the site shows ads, needs consent in the EU and UK, will have children among
  its players, and accepts games from other people. These are the places where a mistake is costly. The
  other pages (About, FAQ, Disclaimer, Advertising Policy, Community Guidelines, Content Reporting Policy)
  are published after the team's own review.
- Copyright complaints have a defined path: the game report form, the takedown policy page and the
  emergency disable switch.

## 7. When something goes wrong

| Situation | First action |
|---|---|
| A live game is malicious or broken | Use the per-game emergency disable; it stops serving immediately |
| An ad provider problem or policy warning | Use the global "all ads off" switch |
| An admin account is suspected stolen | Disable the account, end all its sessions, review the audit log |
| A secret has leaked | Rotate it, redeploy, review access logs |
| Data loss | Restore from backup following [deployment.md](./deployment.md) |

Every incident ends with a short written note: what happened, how it was found, what was changed so it does
not happen again.

## 8. Security checklist for every change

- [ ] All new inputs are validated with a Zod schema.
- [ ] New admin routes declare a permission; new public routes return published data only.
- [ ] No secret, token or personal data is logged, returned to the browser or sent to a game.
- [ ] Any user-supplied HTML is sanitised; any user-supplied URL is validated.
- [ ] State-changing routes are covered by CSRF protection and a rate limit where abuse is possible.
- [ ] Sensitive actions write to the audit log.
- [ ] New third-party scripts or network calls are justified, recorded and allowed in the CSP on purpose.
- [ ] Tests cover the "not allowed" path, not only the happy path.

## 9. Security review (P8-PL-09)

The review of 2026-12-17 against the code, before launch: every protection this file names, where it is
built, the test that proves it, and the result. **Verified**: the protection is built and a test that runs
in CI proves it. **Fixed**: the review found a gap and closed it in this step, with a regression test.
**Gap**: open. **Blocked**: it needs the deployed staging hosts, a real server or an owner action. Tests are
named by file; `scenario N` is `tests/e2e/scenarios/N-*.spec.ts`. The plan step is
[plans/phase-8-production-hardening.md](./plans/phase-8-production-hardening.md) P8-PL-09.

### 9.1 Section 4, row by row

| Protection | Where it is built | Test | Result |
|---|---|---|---|
| **4.1** Own origin per game, `__Host-` HTTP-only cookies, exact `Origin` and CSRF token | `packages/game-adapters/src/frame/frame-builder.ts`, `apps/api/src/common/auth/session-cookie.ts`, `csrf.ts` | `csrf.integration.test.ts` (a game-host origin, no origin, no token, a cookie without the prefix), `admin-auth.routes.integration.test.ts` (cookie attributes), scenario 5 (the previewed game's call to the admin API refused with the admin cookie), `tests/e2e/public-site/hostile-game.spec.ts` (new: the game sees no cookie and cannot reach our API) | Verified |
| 4.1 Sharing the `zappyo.games` site: no `Domain` cookie, only our own names read | `session-cookie.ts`, the cookie readers of `admin-session.ts` and `player-session.ts` | `admin-auth.routes.integration.test.ts`, `player-auth.routes.integration.test.ts` and `ratings.integration.test.ts` (no `Domain`; the player and voter checks are new), `player-auth.routes.integration.test.ts` "reads only its own __Host- cookie…" (new: the name without the prefix and 40 tossed cookies change nothing) | Verified |
| 4.1 Public Suffix List entry | Withdrawn by [decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md): not possible for one-label hosts | — | Not applicable |
| 4.1 One game cannot read another's data | One host per game (`frame-builder.ts`, the proxy's `game-host.inc.template`) | `proxy.integration.test.ts` "builds the key from the host…", `frame-builder.test.ts` | Verified |
| 4.1 No top navigation, popups and downloads restricted | `buildSandbox` in `frame-builder.ts` (only `allow-popups` and `allow-forms` can be added, by an admin) | `frame-builder.test.ts` "never gives an external game a forbidden sandbox token…", `real-builds/game-page.spec.ts` (`FORBIDDEN_SANDBOX_TOKENS`), `hostile-game.spec.ts` (new: `top.location` and `window.open` fail on the website and in the admin preview) | Verified |
| 4.1 Camera, microphone, location, payments | `buildPermissionsPolicy` (`apps/api/src/modules/game-builds/game-document-headers.ts`), `buildAllow` | `game-document-headers.test.ts`, `frame-builder.test.ts`, scenario 5 (`camera=()` on the served preview) | Verified |
| 4.1 Per-game policy with a network allowlist | `buildContentSecurityPolicy` in `game-document-headers.ts`, added by the proxy (`game-document.inc.template`) | `game-document-headers.test.ts`, `proxy.integration.test.ts` "asks the API… then adds the per-game headers", `origin-check.routes.integration.test.ts` "serves the strictest headers when the stored configuration cannot be read", scenario 5, `hostile-game.spec.ts` (new: our API, the website's and admin's API, `10.0.0.1`, `169.254.169.254`, a WebSocket and an image beacon all stopped inside the browser) | Verified |
| 4.1 Every `postMessage` checked | `packages/game-adapters/src/messaging/host-messenger.ts` | `host-messenger.test.ts` (eight drop cases), `game-page.spec.ts` (a ready message from another origin changes nothing), `hostile-game.spec.ts` (new: a made-up session, a frame the game made and a non-protocol message are dropped, shown in the preview's event log) | Verified |
| 4.1 The page sends a game no token or personal data | The host sends only `host_init`, answers and pause/resume/mute, each with a strict schema (`packages/game-sdk/src/messages.ts`) | `host-messenger.test.ts` "sends pause, resume and mute in the session, to the exact game origin", `messages.test.ts` | Verified |
| 4.1 Draft builds need a signed preview token; never on a public host | `apps/api/src/modules/game-builds/preview-token.ts`, `/internal/preview-check`, `/internal/game-origin-check` | `origin-check.routes.integration.test.ts`, `proxy.integration.test.ts` (preview hosts), scenarios 5 and 21 | Verified |
| 4.1 Emergency disable per game | `publication` in `apps/api/src/modules/games/`, the worker's `disable-game-origin` job | `publication.routes.integration.test.ts` "emergency disable", `disable-game-origin.integration.test.ts`, `proxy.integration.test.ts` (a refused game is `404`) | Verified |
| 4.1 External games: trusted domains, HTTPS, sandbox, daily check | `external-source.check.ts`, `common/http/safe-fetch.ts`, `buildExternalUrl`, the worker's `check-external-urls` | `external-source.check.test.ts`, `external-source.routes.integration.test.ts`, `safe-fetch.test.ts` and `.integration.test.ts`, `check-external-urls.test.ts`, scenario 15 | Verified |
| **4.2** Paths that leave the folder, symlinks, devices, absolute paths | `apps/worker/src/game-processing/zip-safety/` | `archive-paths.test.ts`, `archive-check.test.ts`, `process-build.integration.test.ts` "hostile fixtures against the pipeline", scenario 22 | Verified |
| 4.2 ZIP bombs | `zip-safety/archive-check.ts`, `stages/extract.ts` | `extract.test.ts`, `process-build.integration.test.ts` (memory and disk used by `evil-zip-bomb.zip` and `evil-lying-sizes.zip`), scenario 22 | Verified |
| 4.2 Malware and suspicious scripts | `stages/malware-scan.ts`, `security-scanning/clamav-client.ts`, `script-heuristics.ts` | `malware-scan.test.ts`, `clamav-client.integration.test.ts`, `script-heuristics.test.ts`, `process-build.integration.test.ts` (infected archive, ClamAV down never `READY`) | Verified |
| 4.2 Server-side code never run; forbidden types refused | `stages/file-check.ts`; builds are static files | `file-check.test.ts`, scenario 22 | Verified |
| 4.2 Uploads straight to storage with size limits | `apps/api/src/modules/uploads/`, `packages/storage` | `uploads.routes.integration.test.ts` (limits before signing), `packages/storage/src/storage.integration.test.ts` (a part URL writes one key, reads nothing, expires) | Verified |
| 4.2 Upload only with `builds.upload` or a submission token | `uploads.routes.ts`, the submission token checks (BE-0029) | `uploads.routes.integration.test.ts` "is refused without an upload permission…", "lets nobody but the owner…", `admin-route-guard.integration.test.ts` | Verified |
| 4.2 Checksums checked; builds immutable | `stages/download.ts` (SHA-256), `stages/store.ts` | `process-build.integration.test.ts` "fails an archive whose checksum is not the declared one", "sends no file twice when STORE runs again" | Verified |
| 4.2 No half-processed files left | `work-folder.ts`, `cleanup-temp-files.job.ts`, `cleanup-upload-sessions.job.ts` | `process-build.integration.test.ts` (hostile fixtures leave nothing), `build-housekeeping.integration.test.ts` | Verified |
| **4.3** Cross-site scripting | Sanitised on save (`apps/api/src/common/html/sanitize.ts`) and on render; React escaping; the enforced website policy (P8-FE-07) | `sanitize.test.ts`, `apps/web/lib/sanitize-rich-text.test.ts`, `tests/e2e/public-site/hostile-rich-text.spec.ts`, `apps/web/tests/security-headers.spec.ts` | Verified |
| 4.3 CSRF | `apps/api/src/common/auth/csrf.ts` | `csrf.integration.test.ts`, `apps/admin/tests/security-review.spec.ts` (CSRF from the browser) | Verified |
| 4.3 SQL injection | Prisma and tagged templates only; **new ESLint rule** refusing `$queryRawUnsafe` and `$executeRawUnsafe` outside tests (`packages/config/eslint/index.js`) | `packages/config/eslint/security-rules.test.js` (new) | Fixed (the lint check [backend/security.md](./backend/security.md) section 1 promised did not exist; no unsafe call was in the code) |
| 4.3 Brute force and credential stuffing | `common/rate-limit/`, `admin-auth/lockout.ts`, the player per-email limit | `rate-limiter.integration.test.ts`, `lockout.routes.integration.test.ts`, `player-auth.routes.integration.test.ts` "rate limits" | Verified (row corrected: a lock is logged at `warn` and audit-logged; no email is sent, finding F4) |
| 4.3 Form spam | `common/bot-check/`, rate limits, email verification of submissions | `bot-check.test.ts`, `apps/web/tests/bot-check.spec.ts`, scenario 16 | Verified |
| 4.3 Scraping and denial of service | Rate limits, `PAGE_SIZE_MAX`, `common/http/request-limits.ts`; Cloudflare in front | `request-limits.test.ts`, `rate-limiter.integration.test.ts`, `database-unavailable.integration.test.ts` | Verified; Cloudflare in front: Blocked (staging) |
| 4.3 Drafts and hidden content answer `404` | The public repositories (`common/catalogue/public-games.ts` and each module's public repository) | `games.public.integration.test.ts`, `categories.public.integration.test.ts`, `tags.public.integration.test.ts`, scenario 12 | Verified |
| 4.3 No internals in errors | `common/errors/error-handler.ts` | `error-handler.test.ts`, `route-contracts.test.ts` (P8-BE-01) | Verified |
| 4.3 Fake plays | `analytics/bot-rules.ts`, the `analytics-ingest` limit, deduplicated trending | `bot-rules.test.ts`, `events.routes.integration.test.ts`, `analytics-correctness.integration.test.ts`, `tests/e2e/analytics-and-settings/trending-follows-activity.spec.ts` | Verified |
| 4.3 Open redirects | `safe-next-path.ts` (website), admin-managed redirects only (`seo/redirects.rules.ts`) | `safe-next-path.test.ts`, `redirects.rules.test.ts`, `redirects.schemas.test.ts` | Verified |
| **4.4** argon2id, rate limit, lockout, optional TOTP | `common/crypto/password.ts`, `lockout.ts`, `totp.ts` | `password.test.ts`, `lockout.routes.integration.test.ts`, `totp.routes.integration.test.ts`, `apps/admin/tests/two-factor.spec.ts` | Verified |
| 4.4 Admin session cookie, expiry, idle timeout, sign out everywhere | `admin-auth/admin-sessions.service.ts` | `admin-auth.routes.integration.test.ts`, `apps/admin/tests/session-hardening.spec.ts` (P8-AD-02), `admin-users.routes.integration.test.ts` "signing an admin out everywhere" | Verified (row corrected: "new login alerts" were never built, finding F4) |
| 4.4 Permissions on the server for every route | `common/auth/permission-guard.ts` (startup fails without one) | `admin-route-guard.integration.test.ts` (with the new "refuses a signed-in player's session…"), `permission-guard.test.ts`, `apps/admin/tests/role-matrix.spec.ts` (P8-AD-01) | Verified |
| 4.4 Audit log | `common/audit/` | `audit-log.integration.test.ts`, `admin-auth.audit.integration.test.ts`, `remove-secrets.test.ts` | Verified |
| 4.4 Malicious game in the admin preview | Preview host, sandbox, host-only admin cookie, `Origin` check | Scenario 5, `game-build-preview.spec.ts`, `game-preview-frame.test.tsx`, `hostile-game.spec.ts` (new) | Verified |
| 4.4 Malicious HTML in a submission or message | Shown as text | `apps/admin/tests/security-review.spec.ts` (untrusted text), `submissions.spec.ts`, `inboxes.spec.ts` | Verified |
| 4.4 No free-form script fields | Ads only through `packages/ad-providers` with validated ids | `packages/validation/src/ads/ads.test.ts`, the provider tests, `apps/admin/tests/advertising.spec.ts` | Verified |
| 4.4 `noindex`, separate host | `apps/admin/lib/security-headers.ts`; Cloudflare Access is optional (owner) | `apps/admin/tests/security-headers.spec.ts`, `tests/outside-access/` (production stack) | Verified |
| **4.5** Secrets only in environment variables; secret scan | Config modules; `.gitleaks.toml` | CI "Dependency audit and secret scan" (9.5) | Verified |
| 4.5 Data stores on the private network only | `docker-compose.prod.yml` | `scripts/src/prod-check/stack-shape.test.ts` "flags a data store that publishes a port", `pnpm prod:check` in CI | Verified; on the real server: Blocked |
| 4.5 Vulnerable dependency | CI audit, Trivy (P8-BE-05) | `pnpm audit --audit-level=high` (9.5), CI "Image scan (Trivy)" | Verified |
| 4.5 Server hardening, backups | `infrastructure/production/setup-server.sh`, decision 0033 | ShellCheck in CI; `pnpm backup:check` | Backups Verified; the server: Blocked (P8-PL-02, P8-PL-03) |
| 4.5 Provider credentials encrypted at rest | `common/crypto/secret-box.ts` | `secret-box.test.ts`, `ads-secrets.integration.test.ts`, `settings.secrets.integration.test.ts`, `reencrypt-secrets.integration.test.ts` | Verified |
| 4.5 Containers non-root, read-only | `docker-compose.prod.yml`, the Dockerfiles | `stack-shape.test.ts`, `pnpm docker:smoke`, `pnpm prod:check` (P8-BE-05) | Verified |

The player and voter cookie checks (`player-auth.routes.integration.test.ts`, `ratings.integration.test.ts`)
were written in the review but not yet run locally; CI runs them (see the plan step).

Section 5 was checked the same way: the headers below in 9.4, sessions above, data (`ip-hash.test.ts`, the
retention jobs' tests such as `cleanup-expired-sessions.integration.test.ts` and
`purge-old-inbox-items.integration.test.ts`, consent in `consent-rules.test.ts`) and logs
(`logger.test.ts`, `request-log.test.ts`, `packages/monitoring/src/scrub.test.ts`,
`csp-reports.routes.integration.test.ts`, the log scan of P8-BE-04): Verified. The header table had two
rows that did not match the code; both are corrected (finding F3).

### 9.2 The hand attacks, as automated tests

| Attack | Test | Result |
|---|---|---|
| A game navigates the top window or opens a popup | `tests/e2e/public-site/hostile-game.spec.ts` (new), on the website's game page and in the admin preview: the page stays, no window opens, the phishing address gets no request | Verified |
| A game reads the site's cookies | The same test: `document.cookie` is empty although the visitor has an HTTP-only and a readable cookie on the website; `parent.document` and `parent.localStorage` are refused. Server side: `csrf.integration.test.ts`, `player-auth.routes.integration.test.ts` | Verified |
| A game posts fake messages to the host | The same test (made-up session, another window, not the protocol: each "Dropped" in the preview's event log); `host-messenger.test.ts`; `game-page.spec.ts` | Verified |
| A game reaches a blocked network address | The same test: the API's own port, the website's and admin's API, `10.0.0.1`, `169.254.169.254`, a WebSocket and an image beacon, each a policy violation in the game and none a request that left the browser | Verified |
| An admin route called with a player session | `admin-route-guard.integration.test.ts` "refuses a signed-in player's session on every non-public route, under either cookie name" (new: every admin route, the player's own CSRF token, the admin origin, `401`); on the production stack `tests/outside-access/src/player-access.outside.test.ts` | Verified |
| A guessed draft build URL | Scenario 21, scenario 5, `proxy.integration.test.ts`, `origin-check.routes.integration.test.ts` | Verified |
| Hostile archives | Scenario 22 and `process-build.integration.test.ts` with every `evil-*` fixture | Verified |
| Hostile rich text | `hostile-rich-text.spec.ts`, the API modules' `findUnsafeRichText` checks, `sanitize.test.ts` | Verified |

The hostile game ran on all five browser projects. It also showed a limit that is not a weakness: a game
cannot frame its own other pages, because their `frame-ancestors` names only the page that frames the game
(the test uses a `srcdoc` frame). A game can still move its own frame to another address the framing page's
`frame-src` allows (another game host or a trusted external game); its sandbox stays, and the player drops
every message from it (`wrong-origin`).

### 9.3 What decision 0016 requires for game hosts (now `{gameKey}.zappyo.games`, decision 0039)

| Rule | Test | Result |
|---|---|---|
| 5.1 `__Host-` cookies only, never a `Domain`, only our own names read | `admin-auth.routes.integration.test.ts`, `player-auth.routes.integration.test.ts` (new checks), `ratings.integration.test.ts` (new check), `csrf.integration.test.ts`, `apps/admin/tests/security-review.spec.ts` | Verified |
| 5.2 `SameSite` not counted on: exact `Origin` and `X-CSRF-Token` | `csrf.integration.test.ts`, scenario 5, `player-access.outside.test.ts` | Verified |
| 5.3 `Cross-Origin-Resource-Policy: same-origin` on API answers | `apps/api/src/app.test.ts` "answers /health/live with the security headers…" | Verified |
| 5.4 `document.domain` never set; `Origin-Agent-Cluster: ?1` | **New lint rule** refusing `document.domain` in every workspace (`security-rules.test.js`); the header in `apps/web/lib/security-headers.test.ts`, `apps/web/tests/security-headers.spec.ts`, `apps/admin/lib/security-headers.test.ts` (new check) and `security-headers.outside.test.ts` | Fixed (no test existed; the code never used `document.domain`) |
| 5.5 No cookie on a game host | `proxy.integration.test.ts` "sets none on a game or preview host, served or refused" (new). The preview cookie the rule allowed was never built: the token is in the path (BE-0007) | Verified |
| 5.6 Public Suffix List entry | Withdrawn (decision 0039) | Not applicable |

### 9.4 The content security policy of each host type

| Host | Policy | Checked by | Result |
|---|---|---|---|
| Website | Enforced since P8-FE-07 (FE-0034): scripts `'self'` and the nonce, no `'unsafe-inline'` or `'unsafe-eval'` in production; `style-src-attr 'unsafe-inline'` only; `frame-src` the game hosts, the trusted external domains and the enabled providers; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`; `upgrade-insecure-requests` over HTTPS; reports to our own API | `security-headers.test.ts`, `page-csp-sources.test.ts`, `proxy.test.ts`, `apps/web/tests/security-headers.spec.ts` (every Playwright test fails on a violation) | Verified. `security-headers.outside.test.ts` still accepted a report-only policy: it now requires the enforced one, with `object-src` and `upgrade-insecure-requests` (runs in CI's "Production stack check"; not run locally) |
| Admin panel | Enforced: scripts `'self'` and the nonce, `connect-src` our origin and the upload host (and Sentry's while a DSN is set), `frame-src` the game hosts on preview screens only, `base-uri 'none'`, `frame-ancestors 'none'` | `apps/admin/lib/security-headers.test.ts`, `apps/admin/tests/security-headers.spec.ts` (P8-AD-05) | Verified |
| Game origin | Per game (`game-document-headers.ts`): `'unsafe-inline'`, `'unsafe-eval'` and WebAssembly allowed because games need them; the network limited to the game's own origin and its admin-listed hosts (HTTPS and WSS only); `object-src 'none'`, `base-uri` and `form-action 'self'`; `frame-ancestors` the website (published) or the admin panel (preview); the strictest policy when the configuration cannot be read | `game-document-headers.test.ts`, `origin-check.routes.integration.test.ts`, `proxy.integration.test.ts`, scenario 5, `hostile-game.spec.ts` | Verified |
| Upload host | `default-src 'none'; frame-ancestors 'none'` and `nosniff`; `sandbox` in the policy and `Cache-Control: private, no-store`; only `PUT` and `OPTIONS` reach Garage, and `GET` or `HEAD` with an `X-Amz-Signature` (a reviewer's signed download, [decision 0036](./decisions/0036-release-stack-gallery-and-signed-downloads.md)); Garage checks every signature (the unsafe-path rule reads the path, never the query string) (`infrastructure/proxy/production/zappyo.conf.template`) | `security-headers.outside.test.ts` (now checks the policy too), `storage-access.outside.test.ts` | Verified by reading; the checks run in CI's production stack check |
| Assets host | `default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox` | `security-headers.outside.test.ts` | Verified |
| API (`/api/`) | `default-src 'none'; frame-ancestors 'none'` | `app.test.ts`, `security-headers.outside.test.ts` | Verified |

The review against the deployed staging hosts (the same outside checks, run by the deploy workflow) waits
for staging: Blocked.

### 9.5 Dependency audit and secret scan

- **Dependency audit.** CI's job "Dependency audit and secret scan" runs `pnpm audit --audit-level=high`;
  it fails on a high or critical finding. Run locally on 2026-12-17: `pnpm audit --audit-level=high` and
  `pnpm audit` both answered "No known vulnerabilities found". The same step was green in the latest CI runs
  on `main` (50048047788, 50052308514). Images: CI's "Image scan (Trivy)", green on both (P8-BE-05).
  A new advisory can turn the job red without a change of ours. When the package comes in through another
  one, the patched version is set under `overrides` in `pnpm-workspace.yaml`, with the reason, until the
  package that pins the old one ships the fix: `effect`, and since 2026-12-27 `mysql2` (GHSA-f763-mv98-7rv9),
  both pinned by Prisma. `mysql2` never runs here: Zappyo uses PostgreSQL only.
- **Secret scan.** The same job runs gitleaks v8.30.1 over the whole history with `.gitleaks.toml` (the
  default rules; `.env.example` allowed) and `.gitleaksignore`. CI run 50052308514 on `main` failed it with
  two findings, both made-up values in `scripts/src/client-bundle-scan/client-bundle-scan.test.ts` (commit
  c81cfbd: a test `HASH_KEY` and an AWS-shaped key the bundle scan must find). They are test fixtures, not
  secrets; `main` commit 01afae7 lists them in `.gitleaksignore`. The gitleaks image is not pulled locally.

### 9.6 Findings

| # | Finding | Severity | State |
|---|---|---|---|
| F1 | The lint check against string-built SQL that [backend/security.md](./backend/security.md) section 1 names did not exist (no unsafe call was in the code) | Low | Fixed: ESLint rule and `security-rules.test.js` |
| F2 | Decision 0016's "never set `document.domain`" had no test, and the admin's `Origin-Agent-Cluster` had no unit test | Low | Fixed: ESLint rule, `security-rules.test.js`, the admin header check |
| F3 | Section 5 said the admin panel sends `Referrer-Policy: no-referrer` and game hosts `strict-origin-when-cross-origin`. The code sends the reverse, on purpose: with `no-referrer` browsers send `Origin: null` on the panel's own writes, which the exact `Origin` check refuses; game pages send `no-referrer` | Low (documentation) | Fixed: the table in section 5 |
| F4 | Sections 4.3 and 4.4 promised a lockout "with notification" and "new login alerts". Neither was built: a lock is logged at `warn` and audit-logged, and nothing tells an admin about a new sign-in | Low | Accepted (2026-12-19): the owner decided the audit log is enough for launch; no email is built ([decision 0038](./decisions/0038-owner-launch-answers.md) point 8) |
| F5 | The production stack's outside check still accepted a report-only website policy, so a return to report-only would pass | Low | Fixed: `security-headers.outside.test.ts` |
| F6 | gitleaks failed on `main` on two test fixtures (9.5) | Low (no secret) | Fixed on `main` (01afae7) |

No high-severity finding was found. No weakness was found by the hand attacks.

**Public Suffix List application: withdrawn (2026-12-19).** With every host one label under
`zappyo.games` ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)), no entry is
possible: listing `zappyo.games` would split the website from its own admin and asset hosts. The rules in
9.3 are the whole defence, and 9.7 adds the outside checks that prove them on the real hosts.

### 9.7 Game hosts one label under `zappyo.games` (decision 0039, 2026-12-19)

Games moved from `{gameKey}.play.zappyo.games` to `{gameKey}.zappyo.games`, next to `admin.zappyo.games`,
so that Cloudflare's free certificate covers them. Nothing in 9.3 changed; these checks were added to prove
from the outside that the separation still holds:

| What | Check | Result |
|---|---|---|
| One wildcard (`domain`, `*.domain`) covers every host, game and preview hosts included | The production-stack check's test certificate names only those two (`scripts/src/prod-check/tls.ts`, `plan.test.ts`); every outside check verifies it. `game-isolation.outside.test.ts` connects to a game and a preview host | Verified: CI run 50494790523, "Production stack check" |
| A name two labels deep (`x.play.zappyo.games`, `admin.{key}.zappyo.games`) gets no certificate | `game-isolation.outside.test.ts`, `production-hosts.test.ts` | Verified (unit test, and CI run 50494790523) |
| Each name reaches its own server block, on production and staging values; the other stack's names are refused; no production name starts with `s` | `scripts/src/proxy/production-hosts.test.ts` (32 cases) and, by hand on 2026-12-19, the real `nginx:1.30-alpine` with the template and a `zappyo.games`/`*.zappyo.games` test certificate (all named, game and preview hosts verified; deeper names and the other stack's names refused at the handshake) | Verified |
| A game host serves no website, admin or API path; a preview host refuses them | `game-isolation.outside.test.ts` (`/`, `/login`, `/games`, `/api/v1/settings`, `/api/v1/admin/auth/session`) | Verified: CI run 50494790523 |
| One game's build is not served on another game's host | `game-isolation.outside.test.ts` | Verified: CI run 50494790523 |
| A game origin gets no CORS answer from the API, and its logins (website and admin) are refused with `CSRF_FAILED` | `game-isolation.outside.test.ts` | Verified: CI run 50494790523 |
| The session cookie is `__Host-`, `Secure`, `Path=/`, without `Domain` | `player-access.outside.test.ts` | Verified: CI run 50494790523 |
| The website's `frame-src` (`https://*.zappyo.games`) also matches our named hosts | The admin panel sends `frame-ancestors 'none'` (`game-isolation.outside.test.ts`, `security-headers.outside.test.ts`); assets and uploads serve no pages | Accepted (decision 0039) |
