# Backend Security

The backend's security checklist. It adds detail to [../security.md](../security.md), which holds the threat
model and the project-wide rules. Read that first.

> **Status (checked against the code at the final docs pass, P8-BE-14, 2026-12-17):** built and reviewed
> in Phase 8. A ticked box is built and tested; an open box says what is missing. The Phase 8 review list
> (section 13) is done locally; its runs on staging are **blocked** until a staging server exists.

## 1. Input validation

| Rule                                | Detail                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Everything is validated at the edge | Params, query, body and headers of every route have a Zod schema. Fastify refuses the request before the handler runs.                                                                                                                                                                                                                                                              |
| Unknown fields are refused          | Body schemas are strict. Extra keys are a `400`, not silently dropped. This stops mass-assignment mistakes. The one exception is `POST /v1/security/csp-reports`: browsers write those reports and add their own fields, so the schema drops what it does not list and the API keeps only directive, blocked host and page path (`route-contracts.test.ts` names this route alone). |
| Sizes are bounded                   | Every string has a maximum length; every array a maximum item count; the JSON body has a size limit per route group (public 1 MiB, admin 4 MiB, the folder-upload manifest 16 MiB; section 15).                                                                                                                                                                                                             |
| Ids                                 | UUID format checked before any query.                                                                                                                                                                                                                                                                                                                                               |
| Sorting and filtering               | Field names come from an allowlist per endpoint.                                                                                                                                                                                                                                                                                                                                    |
| Job payloads                        | Validated when queued and again when run.                                                                                                                                                                                                                                                                                                                                           |
| Settings and JSON columns           | Validated by the schema of that settings group or config before writing.                                                                                                                                                                                                                                                                                                            |
| Environment variables               | Validated at startup.                                                                                                                                                                                                                                                                                                                                                               |
| Proxy headers                       | `X-Forwarded-*` and the CDN's client-IP header are trusted only from the proxy's address.                                                                                                                                                                                                                                                                                           |

### Rich text

- Admin-written HTML (game descriptions, pages, blog posts, FAQ answers) is **sanitised on the server when
  saved**, with one shared allowlist: basic formatting, headings, lists, links, images from our media
  library, tables. No scripts, no event attributes, no `style`, no iframes, no forms.
- Links to other sites get `rel="noopener nofollow"`; a host on the sanitiser's trusted list gets
  `noopener` only, and links to our own site get no `rel`. Only `http`, `https`, `mailto` and paths on our
  site are kept: `javascript:`, `data:` and every other address lose their `href`. The admin's own `rel`
  and `target` are dropped.
- Images are kept only from the assets host under `/media/` (the media library).
- The allowlist is final for Phase 4 (pages, blog posts and FAQ answers use it unchanged); the only Phase 4
  change is that the trusted list is the `seo` settings' `trustedLinkHosts`, read on every save (P4-BE-02).
- Built in P2-BE-08: `createHtmlSanitizer()` in `apps/api/src/common/html/sanitize.ts` (sanitize-html,
  [decision 0015](../decisions/0015-sanitize-html-for-rich-text.md)) holds the allowlist; `buildApp` creates
  one and passes it to every module that writes HTML (categories today). Since P2-AD-04 the rules
  themselves (tags, attributes, link and image addresses) live in `@zappyo/validation`
  (`src/rich-text/rich-text-rules.ts`), shared with the admin editor and viewer
  ([AD-0010](../adminpanel/decisions/AD-0010-tiptap-editor-and-dompurify-viewer-on-shared-rules.md)).
- The sanitised HTML is what the API returns. The website can render it without sanitising again, but must
  never render unsanitised editor JSON as HTML.
- No CMS field accepts raw third-party JavaScript. Ad and analytics tags are configured only through their
  own validated settings.

### Email

- Every value put into an email is user text until proven otherwise (a developer's game title, a visitor's
  name and message, a report's page address). `@zappyo/email-templates` escapes every value in the HTML
  part (`escapeHtml`), writes a visitor's message as a quote of plain text (line breaks become `<br>`, never
  markup), and makes every subject one line (`oneLine`: control characters and line breaks become spaces,
  so a value cannot add a header). Each Phase 6 template has a unit test with hostile values (P6-BE-15).
- The sender address is always `EMAIL_FROM`; settings can change only its display name and the Reply-To.
  A contact message's staff email answers to the visitor (Reply-To), never "from" them.
- Logs never hold an email address: the notifier logs the template and the `dedupeKey` (ids and a SHA-256
  prefix of the address), and the worker's log transport writes the subject and text only.

### SQL

- All queries go through Prisma or parameterised tagged templates. String-built SQL is forbidden and checked
  by lint: `no-restricted-properties` in `packages/config/eslint/index.js` refuses `$queryRawUnsafe` and
  `$executeRawUnsafe` outside test files (added by the security review, P8-PL-09; test
  `packages/config/eslint/security-rules.test.js`). The same rule refuses `document.domain` everywhere
  (decision 0016).

## 2. Rate limits

Counters live in Redis. The limits are fixed in code (`DEFAULT_RATE_LIMITS` in
`apps/api/src/common/rate-limit/buckets.ts`); they are not admin settings (`buildApp` takes other values
only from tests). A blocked request gets `429` with `Retry-After`.

How it works (`apps/api/src/common/rate-limit/`): fixed-window counters (`INCR`, expiry set on the first
request of a window). The subject (`ip:…`, `email:…`) is hashed with a keyed hash (HMAC-SHA256 with a key
derived from `HASH_KEY`, P8-BE-04) before it goes into the key, so Redis never holds raw IP addresses or emails,
and a plain hash of every IPv4 address cannot reverse them. Every `/v1/admin/` route counts against `global-admin` and every
other `/v1/` route against `global-public`; a route adds its own bucket with `config: { rateLimit: '<bucket>' }`.
When Redis cannot be reached, `admin-login`, `player-login`, `register`, `password-reset`, `contact`,
`game-report`, `submission-create` and `email-resend` refuse the request (`503 SERVICE_UNAVAILABLE`); the
others let it through. `global-admin` counts per session when the request carries the admin session cookie (the token is hashed
before it reaches Redis) and per IP otherwise; route buckets such as `admin-login` count per IP. The
website server's own requests (its page renders), which carry the right `X-Website-Secret`
(`API_WEBSITE_SECRET`), are not counted in any IP bucket: they all come from one address
([BE-0025](./decisions/BE-0025-website-server-requests-are-not-rate-limited-per-ip.md)).

| Bucket              | Applies to                                                                                                                                                          | Limit           | Key                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `global-public`     | Every public route                                                                                                                                                  | 300 / minute    | IP                                                                                                                                                        |
| `global-admin`      | Every admin route                                                                                                                                                   | 600 / minute    | Session                                                                                                                                                   |
| `admin-login`       | `POST /v1/admin/auth/login` and every admin route that checks a password or a code: password reset and change, TOTP verify, confirm and disable, new recovery codes | 10 / 10 minutes | IP; plus account lockout                                                                                                                                  |
| `player-login`      | `POST /v1/auth/login` and every player route that checks a password or a link token: password reset and change, account deletion                                    | 10 / 10 minutes | IP; login also per email                                                                                                                                  |
| `register`          | `POST /v1/auth/register`                                                                                                                                            | 5 / hour        | IP and email                                                                                                                                              |
| `password-reset`    | The "forgot password" routes (admin and player), which send an email                                                                                                | 5 / hour        | IP; the player route also per email                                                                                                                       |
| `search`            | `/v1/search`, suggestions                                                                                                                                           | 60 / minute     | IP                                                                                                                                                        |
| `rating`            | Rating routes (`PUT` and `DELETE …/rating`)                                                                                                                         | 30 / minute     | IP                                                                                                                                                        |
| `analytics-ingest`  | `POST /v1/analytics/events`                                                                                                                                         | 120 / minute    | IP (the route) and per-tab id (the service; the limiter hashes it)                                                                                        |
| `contact`           | `POST /v1/contact`                                                                                                                                                  | 5 / hour        | IP                                                                                                                                                        |
| `game-report`       | `POST /v1/games/{slug}/reports`                                                                                                                                     | 10 / hour       | IP                                                                                                                                                        |
| `submission-create` | `POST /v1/submissions`                                                                                                                                              | 3 / day         | IP. Beside it, one email may send `submissions.maxPerEmailPerDay` submissions in 24 hours, counted in Postgres (`429 SUBMISSION_LIMIT_REACHED`, P6-BE-03) |
| `submission-upload` | Every `/v1/submissions/{submissionId}/…` upload route, file removal and `uploads-finished` (P6-BE-05)                                                               | 30 / hour       | IP; the upload token is checked on every call                                                                                                             |
| `upload-sign`       | `POST /v1/admin/upload-sessions/{uploadSessionId}/parts`, the admin's part and file signing (applied since P8-BE-01)                                                | 2,000 / hour    | IP                                                                                                                                                        |
| `email-resend`      | `POST /v1/auth/verify-email/resend`; `POST /v1/submissions/resend-verification` (P6-BE-04)                                                                          | 3 / hour        | IP                                                                                                                                                        |
| `submission-status` | `POST /v1/submissions/status`, `…/status/upload-token` (P6-BE-07) and `POST /v1/submissions/verify-email` (P6-BE-04)                                                | 60 / hour       | IP; lets the request through when Redis is down (the token is 256 random bits)                                                                            |
| `csp-report`        | `POST /v1/security/csp-reports` (P8-FE-07)                                                                                                                          | 30 / minute     | IP; lets the request through when Redis is down (it only adds a log line)                                                                                 |

Cloudflare adds a first layer of limits and bot protection in front; our limits must work without it.

Public forms that create something (submission, contact, game report) also require an
**`Idempotency-Key`** header, a UUID the browser makes once per form (decision 0028 section 4, P6-BE-02,
`apps/api/src/common/http/idempotency.ts`). A route turns it on with one line,
`config: { idempotency: true }`. The first `2xx` answer is kept in Redis for 24 hours under the route and
key, with a hash of the route parameters and body (without `botCheckToken`). The same key and request get
that answer again (`Idempotent-Replayed: true`) without running the bot check or the handler; another
request with the key is `422 IDEMPOTENCY_KEY_REUSED`; a repeat while the first still runs is
`409 IDEMPOTENCY_KEY_IN_PROGRESS`; a missing or malformed key is `400`. A refused or failed request frees
the key. Redis down is `503` (fail closed). The route's rate limit still counts each try.

Public forms (contact, game report, submission, registration) also require a **bot check token** that the API
verifies server-side: Cloudflare Turnstile ([decision 0029](../decisions/0029-cloudflare-turnstile-for-public-forms.md)),
built in P6-PL-03 (`apps/api/src/common/bot-check/`). A route turns it on with one line,
`config: { botCheck: true }`; the browser sends the widget's token in the body as `botCheckToken`.

- One `siteverify` call per token (secret, token, the caller's address and an idempotency key), at most
  3 seconds. It **fails closed**: no token or a refused token is `403 BOT_CHECK_FAILED`; a timeout, an HTTP
  error, an unreadable answer, or Cloudflare refusing our secret (`missing-input-secret`,
  `invalid-input-secret`, `internal-error`) is `503 BOT_CHECK_UNAVAILABLE` with `Retry-After: 60`, logged at
  `error`. A refused token is logged at `info` with Cloudflare's error codes only.
- The check runs in a `preHandler` hook: after the body passed its schema (a form with a mistake keeps its
  single-use token) and after the idempotency replay (P6-BE-02), so a retried request whose first answer is
  kept is not checked again.
- `BOT_CHECK_MODE` is `turnstile` (default; `BOT_CHECK_SECRET_KEY` is then required) or `test`, which never
  calls Cloudflare and accepts only `XXXX.DUMMY.TOKEN.XXXX`. The API refuses to start with `test` in
  production. Local development, CI and every test use `test`; no test reaches Cloudflare.
- Routes with the check: `POST /v1/auth/register` (P6-PL-03); the submission, contact and game report forms as
  they are built (P6-BE-03, P6-BE-13, P6-BE-14).
- The secret key is an environment variable read only by the API config.
- Analytics bot rules (P7-BE-03, [analytics.md](./analytics.md) section 5): headless and automated browsers are
  stored as suspected bots. `ANALYTICS_TEST_TRAFFIC=allow` lifts that one rule for the Playwright servers
  (set in their configs); the API refuses to start with it in production. Known crawlers stay bots.

## 3. Authentication and sessions

Full detail: [auth-and-permissions.md](./auth-and-permissions.md). Checklist:

- [x] argon2id for passwords; hashes carry their parameters.
- [x] Session, CSRF, reset, invite and recovery values stored hashed.
- [x] `__Host-` cookies: HTTP-only, Secure, SameSite=Lax, no Domain.
- [x] No cookie is ever set with a `Domain` attribute; only our own cookie names are read.
- [x] The anonymous voter cookie `__Host-zappyo_voter` (HTTP-only, Secure, SameSite=Lax) is set only when a
      visitor votes, and only its keyed hash (HMAC with a key derived from `HASH_KEY`) is stored
      ([BE-0022](./decisions/BE-0022-ratings-and-the-anonymous-voter.md)).
- [x] A request from a game-host `Origin` is refused even with a valid session cookie.
- [x] Token rotated after two-factor and after a password change.
- [x] Admin two-factor optional and off by default (decision 0019); a session waiting for the code can reach
      only the code check, the session read and logout.
- [x] CSRF: `Origin` check and `X-CSRF-Token` on every state-changing request with a session.
- [x] The one exception to the `Origin` check is a route marked `config: { browserReport: true }`, today
      only `POST /v1/security/csp-reports`: browsers send those reports without one; the route reads no session
      and changes nothing but a log line and a Sentry count
      ([BE-0041](./decisions/BE-0041-operations-health-check-and-csp-reports.md)).
- [x] Same response and timing for unknown email, wrong password and locked account.
- [x] Every admin route declares a permission; startup fails if one does not.
- [x] An admin cannot grant, remove or manage permissions they do not hold; the last Super Admin is protected.
- [x] Player routes filter every query by the session's player id: every `/v1/me/…`, rating and account
      route takes the id from the session (`requirePlayerSession`, `requireVerifiedPlayer`) and no route takes
      a player id; tried from the outside by `tests/outside-access/src/player-access.outside.test.ts` (P8-BE-03).

## 4. Upload authorisation

| Rule                  | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who may upload        | Admin with `builds.upload` (games) or `media.manage` (media); a developer only with a valid submission upload token, only for that submission.                                                                                                                                                                                                                                                                                                        |
| Session-bound         | An upload session belongs to one admin (or one submission) and one target. Only its owner can sign parts or complete it.                                                                                                                                                                                                                                                                                                                              |
| Signed URLs           | Short-lived, one `PUT` on one exact key in the quarantine bucket. No read, list or delete.                                                                                                                                                                                                                                                                                                                                                            |
| Limits before signing | Declared size, file count and paths are checked before any URL is issued, and real sizes are checked again on completion and during processing.                                                                                                                                                                                                                                                                                                       |
| Quarantine            | Uploads land only in `zappyo-quarantine`. Nothing there is ever served to a browser.                                                                                                                                                                                                                                                                                                                                                                  |
| Types                 | Media uploads are verified by content (real image decoding with sharp), not by extension or declared type. SVG is refused for uploads at launch.                                                                                                                                                                                                                                                                                                      |
| Processing            | All checks in [game-pipeline.md](./game-pipeline.md). Uploaded code is never executed on our servers.                                                                                                                                                                                                                                                                                                                                                 |
| Submission tokens     | `UPLOAD` (24 hours), `EMAIL_VERIFY` (24 hours, single use) and `STATUS` (180 days) are 256 random bits; only their SHA-256 is stored, they travel in a body or the `x-submission-token` header (never a query string, so never in access logs), and they are never logged. A wrong upload token is `403` whichever part was wrong ([BE-0029](./decisions/BE-0029-submission-flow-details.md)).                                                        |
| Submitted files       | Every role (game ZIP, icon, screenshots) stays in quarantine. A ZIP is checked by the full build pipeline and ClamAV; an image is scanned by ClamAV and decoded with sharp, and the admin panel sees only the re-encoded WebP copy (`…/files/{fileId}/image`, `private, no-store`, `nosniff`). Malware or an unsafe archive rejects the submission. Tested with every `evil-*` fixture and the EICAR file, generated at run time and never committed. |
| Preview               | Draft builds and submission preview builds are reachable only with a signed, short-lived preview token on the preview host. The proxy serves a preview only from the folder the preview check names, and only if it is `games/{the host's key}/builds/{the URL's build}` or `submissions/{uuid}/builds/{the URL's build}`; a game host can never name `submissions/` or `uploads/` (proxy integration tests, P6-BE-09).                               |
| Downloads for review  | An admin with `submissions.review` can get a five-minute signed download URL (`Content-Disposition: attachment`) for a **clean** quarantined file; the action is audit-logged (`submissions.file_downloaded`). The admin panel never receives a storage key.                                                                                                                                                                                          |

## 5. Secrets and encryption

| Secret                                                                                                                                                                                                                                                                                                                                          | Where it lives                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Database, Redis, storage and SMTP credentials; session, token and revalidate secrets; `ENCRYPTION_KEY`; `HASH_KEY`; bot-check secret                                                                                                                                                                                                            | Environment variables, injected at deploy. Never in Git, never in the database, never in logs. |
| Ad provider credentials and API tokens (P5-BE-02): only the names in `AD_PROVIDER_SECRET_FIELDS` (`packages/validation/src/ads/ad-providers.schemas.ts`), today `adsense_display.reportingRefreshToken`. Publisher ids, AdSense slot and channel ids, H5 Games Ads channel ids and `ads.txt` lines are public by design (the browser sees them) | `ad_providers.secret_config_encrypted` (one encrypted JSON object per provider)                |
| Secret settings (for example SMTP password, if managed in the admin panel)                                                                                                                                                                                                                                                                      | `site_settings.secret_value_encrypted`                                                         |
| TOTP secrets                                                                                                                                                                                                                                                                                                                                    | `admin_users.totp_secret_encrypted`                                                            |

The database has two passwords in production ([BE-0044](./decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)):
`POSTGRES_PASSWORD`, the owner's, reaches only PostgreSQL, the migrate step and the backup;
`POSTGRES_APP_PASSWORD`, the app role's, reaches only the API, the worker and the migrate step, which sets
it on the role as a SCRAM-SHA-256 verifier made in Node, so no statement text holds it. Both are random and
must differ (the migrate step refuses the same value).

Encryption rules:

- AES-256-GCM with a random nonce per value. Stored as `version:nonce:ciphertext:tag`.
- The key (`ENCRYPTION_KEY`) is 32 random bytes from the environment, as 64 hex characters
  (`openssl rand -hex 32`). The `version` prefix allows key rotation: raise `ENCRYPTION_KEY_VERSION` with the
  new key, list the old one in `ENCRYPTION_KEYS_PREVIOUS` (`<version>:<hex>`), new writes use the new key,
  old values are re-encrypted by `pnpm --filter @zappyo/api reencrypt-secrets` (`node dist/reencrypt-secrets.js`
  in the image; `apps/api/src/secret-rotation/`), then the old key is removed. The script reads and decrypts
  every value of every encrypted column (`ENCRYPTED_COLUMNS`) before it writes anything, stops with nothing
  changed when one cannot be read, writes each value with a compare-and-set (a value changed meanwhile is left
  for the next run) and leaves `updated_at` alone; a second run changes nothing. The steps are the runbook
  "Rotate a secret" ([kyp/runbooks.md](../runbooks.md)). Drilled locally on 2026-12-17 (P8-BE-04).
- **`HASH_KEY`** (P8-BE-04, [decision 0031](../decisions/0031-phase-8-production-rules.md)): 32 random bytes as
  64 hex, separate from `ENCRYPTION_KEY`, for the keyed hashes that must stay comparable over time: client IP
  addresses, the anonymous voter, and rate-limit subjects. `createKeyedHasher(HASH_KEY, label)` derives one
  key per use (`HMAC(HASH_KEY, label)`). It is never rotated: a new value only resets rate-limit counts,
  makes old IP hashes stop matching new ones and lets anonymous visitors vote again. Production refuses to
  start when it equals the current or a previous `ENCRYPTION_KEY`. Preview tokens stay derived from
  `ENCRYPTION_KEY`, so a rotation ends open previews (accepted).
- One `encryptSecret()` / `decryptSecret()` pair in `common/crypto/`. Nothing else implements crypto: the
  API's lint config refuses `node:crypto` and `argon2` imports anywhere else in `src/`.
- Secret values are **write-only** in the API: responses return `{ isSet: true }` or a masked hint, never the
  value.
- The public settings endpoint is built from an allowlist of public keys, not by removing secret ones
  (built: `settings.service.ts`, `buildPublicSettings`). A group's secret fields are stored together as one
  encrypted JSON object.
- The public ad configuration is built the same way (P5-BE-07, `public-config.builder.ts`): it copies named
  public fields (`PublicAdsConfigSchema`), never a provider row. The admin provider answer shows each secret
  as `{ isSet }`; a secret name outside `AD_PROVIDER_SECRET_FIELDS` is refused with `400`, and an unknown
  public field too (strict schemas). `ads-secrets.integration.test.ts` stores a marked value in every
  provider secret and checks it appears in no public answer (`/v1/ads/config`, `/v1/ads/ads-txt`,
  `/v1/settings`), no admin ads or settings read, no `ads.*` audit entry, and not in plain text in the
  provider row.

## 6. Response headers the API sets

| Header                         | Value                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `X-Content-Type-Options`       | `nosniff`                                                                                  |
| `Referrer-Policy`              | `strict-origin-when-cross-origin`                                                          |
| `Cache-Control`                | `no-store` on admin, auth and error responses                                              |
| `Content-Security-Policy`      | `default-src 'none'; frame-ancestors 'none'` on API responses (they are JSON, never pages) |
| `Cross-Origin-Resource-Policy` | `same-origin` (never `same-site`: game hosts are the same site)                            |
| `Strict-Transport-Security`    | Set at the proxy for every host                                                            |
| `X-Request-Id`                 | The request id                                                                             |

CORS: **off.** Browsers reach the API same-origin through the proxy
([decision 0008](../decisions/0008-same-origin-api-through-the-proxy.md)). The API sends no
`Access-Control-Allow-Origin` header and never trusts a request because of where it says it came from. Game
origins can never call authenticated endpoints: the browser may attach the visitor's cookie, because game
hosts are the same site, but the `Origin` check and the CSRF token refuse every such request
([decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md)).

Headers for game files are a different topic: see [game-pipeline.md](./game-pipeline.md).

## 7. Internal endpoints

- `/health/*` and `/internal/*` are reachable only on the private network. The proxy does not forward them
  from the internet, and the API also checks a shared secret header on `/internal/*`: `X-Internal-Secret`
  must equal `API_INTERNAL_SECRET` (at least 32 characters, required at startup), compared in constant time
  before anything else is read (`isInternalCaller`, `common/http/internal-caller.ts`). Without it the
  answer is `403` (P2-BE-19). The proxy and the worker (`POST /internal/publish-scheduled`, P2-BE-21, and
  `/internal/external-url-checks`, P2-BE-22,
  [BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)) send it; all three
  services refuse to start without it.
- The worker's submission calls (`POST /internal/submissions/{id}/scan-finished` and
  `/internal/submissions/requeue-stuck-scans`, P6-BE-06) use the same secret. The preview check's
  `X-Zappyo-Preview-Prefix` answer is never trusted as is: the proxy accepts only the two shapes above.
- Preview tokens are signed with a key derived from `ENCRYPTION_KEY` for that use only (`deriveSecret` in
  `common/crypto/`, label `zappyo-build-preview-token`). Rotating `ENCRYPTION_KEY` ends every open preview,
  which is harmless because they last 15 minutes. A token names one game key, one build and one admin. It is
  refused once that admin is deactivated or deleted, or the build stops being `READY`. A token of kind
  `submission` (P6-BE-09) names a submission's preview key, its preview build and the admin; it is refused
  once the file is no longer clean and `READY`, its files are deleted, or the submission is rejected,
  expired or converted.
- Swagger UI and the JSON document are served at `/docs` only outside production (`config.docs.enabled`,
  `common/openapi/openapi.ts`); a production API has neither.

## 8. Audit logging

Written with `audit.record(entry, transaction)` (`apps/api/src/common/audit/`) inside the same transaction
as the change, so a change without a log entry cannot exist. Authentication events are the one exception:
most of them (a failed sign-in, a wrong code) change nothing, so they are written straight after the event
without a transaction. Built so far: `auth.login.succeeded` (after the password when two-factor is off, after the code when it is
on; `details.method` is `password`, `totp` or `recovery-code`), `auth.login.failed` (with
the reason: `unknown-email`, `no-password-yet`, `disabled`, `locked`, `wrong-password`; the typed email is
never stored), `auth.two_factor.failed`, `auth.two_factor.enrolled`, `auth.two_factor.disabled`, `auth.recovery_codes.regenerated`,
`auth.account.locked`, `auth.logout`, `auth.session.ended`, `auth.session.others_ended`, `auth.profile.updated`, `auth.password.reset_requested`,
`auth.password.reset`, `auth.password.changed`, `auth.password.change_failed`, `auth.invite.accepted`, and
the account changes `admin_users.*` (including `admin_users.invite_resent`) and `roles.*`, and from Phase 2
the catalogue changes `categories.*` (created, updated, reordered, merged, deleted) and `tags.*` (created,
updated, merged, deleted), `game_builds.*` (uploaded when an upload becomes a build, updated, retried, cancelled, activated with
from → to, deleted with the version and the reason: `admin`, or `retention` with no admin for the daily
purge), `media.*` (uploaded,
updated, deleted) and `games.*` (created, updated, deleted, restored, deleted_forever with the title, slug,
game key, status and number of builds, duplicated, media_updated,
runtime_config_updated, and the publication changes submitted_for_review, published, scheduled,
schedule_cancelled, unpublished, archived, with the status before and after; disabled and enabled, with the
admin's reason; external_source_updated, with the URL and check result before and after; reordered, with
the games placed first, and no single game as its entity). A bulk action writes, for each game it changes,
the same entry as the one-game route, in that game's own transaction. The scheduled
publish writes `games.published` or `games.schedule_cancelled` with no admin (the system), and the daily
external URL recheck writes `games.external_check_changed` with no admin when a game's check status changes. The list of actions is `AUDIT_ACTIONS`.

| Always logged         | Examples                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication events | Login success and failure, logout, two-factor turned on, turned off and reset, password change and reset, lockouts                                                                                                                                                                                                                                                                                          |
| Admin account changes | Create, disable, enable, role and permission changes                                                                                                                                                                                                                                                                                                                                                        |
| Game lifecycle        | Create, edit, publish, schedule, unpublish, archive, disable, delete, restore, manual order (bulk actions log each game)                                                                                                                                                                                                                                                                                    |
| Build lifecycle       | Upload completed, activate (with from → to build), delete, override of detection, preview token issued                                                                                                                                                                                                                                                                                                      |
| Catalogue and content | Category and tag create, edit, merge, delete; page and post publish, unpublish, delete, revision restore                                                                                                                                                                                                                                                                                                    |
| Money and risk        | Built (P5-BE-12): `ads.switched_off` and `ads.switched_on` (with the reason), `ads.settings_updated`, `ads.consent_updated`, `ads.txt_updated`, `ads.provider_updated` (public values before and after; secrets only as names under `encryptedFields.set` and `.cleared`), `ads.provider_checked`, `ads.placement_*`, `ads.unit_*`, `ads.campaign_*` (`created`, `updated`, `deleted`), `games.ads_updated` |
| Submissions           | Built (P6-BE-08 to P6-BE-11): `submissions.changes_requested`, `submissions.approved`, `submissions.rejected`, `submissions.converted`, `submissions.preview_issued`, `submissions.file_downloaded` (never a token or signed URL); built (P6-BE-12): `developers.updated` (`details.changedFields`, the names only: the notes and names are personal data)                                                  |
| Inboxes               | Not in the audit log: each contact message and game report keeps its own append-only events table (status, priority, resolution and notes, with the admin), [BE-0028](decisions/BE-0028-inbox-events-and-links.md)                                                                                                                                                                                          |
| Settings              | Every settings group save, `settings.updated` (values before and after; secret fields only as the names that changed, `encryptedFieldsChanged`, never their content)                                                                                                                                                                                                                                        |
| Sensitive reads       | Signed download of a quarantined file                                                                                                                                                                                                                                                                                                                                                                       |

Each entry has: who, action, entity, a short summary, before/after details (with secrets and personal data
removed), request id, hashed IP, user agent, time. The application has no code path that updates or deletes
audit rows, and the database refuses an update itself: `audit_logs` has the `forbid_update()` trigger (P7-BE-09;
a delete stays possible for retention). Admins read the log with `audit-logs.view` through
`GET /v1/admin/audit-logs` and `…/{auditLogId}`, which never return the IP hash. The bin purge writes
`games.deleted_forever` with no admin (P7-BE-12).

- **Secrets:** `removeSecrets()` replaces, at any depth, every value whose key names a secret (`password`,
  `token`, `secret`, `totp`, `recoveryCode`, `otpauth`, `cookie`, `authorization`, `credential`, `apiKey`,
  `privateKey`, or ending in `hash`) with `"[removed]"`. Personal data stays out of `summary` and `details`
  by the caller's choice.
- **IP addresses** are stored only as a keyed hash (`createIpHasher`, HMAC-SHA256 with a key derived from
  `HASH_KEY`), in the audit log, `admin_sessions` and the contact and report rows. A plain SHA-256 of an
  IPv4 address can be reversed by trying every address; the keyed hash cannot without the key. A key change
  only means old and new hashes of the same address no longer match.

## 9. Safe error output

- Public error bodies contain only `code`, a safe `message`, optional validation `details` and `requestId`.
- Never in a response: stack traces, SQL, file system paths, storage keys of private files, internal host
  names, library versions.
- Unknown errors always become a generic `500`. The real error is logged with the request id and, when
  `SENTRY_DSN` is set, sent to Sentry through the scrubber with the request id, route pattern, method, status
  and code (every `5xx` but maintenance mode;
  [BE-0040](./decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)). Expected `4xx` answers are
  never sent.
- "Not found" and "not allowed to see" look identical on public routes (`404`), so a draft game's existence is
  never revealed.
- Login, reset and registration responses do not reveal whether an email exists.

## 10. Outbound requests (SSRF)

The backend makes outbound calls for: external game URL checks, SMTP, the bot-check verifier, ad provider
APIs, the CDN purge API, and the website's revalidate endpoint.

- Calls to **admin-supplied URLs** (external games) go through one safe-fetch helper,
  `apps/api/src/common/http/safe-fetch.ts` (built in P2-BE-22):
  - `https://` only, no user name or password in the address, the default port only;
  - the host on the trusted external domains list (settings group `games`), checked before any lookup;
  - every address the name resolves to must be public: private, loopback, link-local, carrier-grade NAT,
    multicast, documentation, benchmarking, reserved, IPv4-mapped, NAT64, 6to4 and Teredo ranges are
    refused. The check runs inside the connection's own DNS lookup, so the address checked is the address
    connected to (no second lookup to trick). An IP address written as the host is checked the same way;
  - redirects are followed by hand (at most 5) and each new address passes every rule again;
  - one 10-second deadline for the whole request, redirects included;
  - only the status and headers are read: the body is dropped unread, so no size cap is needed (Node limits
    headers to 16 KB);
  - a generic `User-Agent: ZappyoEmbedCheck/1.0`, no cookies and nothing about who runs the check.
    The tests' local HTTPS site (`test/helpers/local-https-site.ts`) is reached through test-only options
    (`lookup`, `isAddressAllowed`, `ca`, `connectPort`) that only `buildTestApp` sets.
- All other outbound hosts are fixed in configuration.

## 11. Dependencies and supply chain

- [x] Exact versions pinned (the `pnpm-workspace.yaml` catalogue has no ranges); `pnpm-lock.yaml` committed.
- [x] `pnpm audit --audit-level=high` runs in CI ("Dependency audit and secret scan"); high and critical
      findings fail the build (P8-BE-05).
- [x] Automated dependency update pull requests are reviewed, not auto-merged: Dependabot, weekly, for the
      pnpm workspace, the GitHub Actions, the Dockerfiles and the Compose files (`.github/dependabot.yml`,
      [decision 0037](../decisions/0037-dependency-update-pull-requests.md), P8-PL-14).
- [x] Docker images are scanned in CI ("Image scan (Trivy)", P8-BE-05). The base images and the
      production service images are named by tag and digest (`node:24-alpine@sha256:…`), so a rebuild cannot
      change them unseen; Dependabot proposes the next digest (decision 0037). A unit test
      (`scripts/src/docker/pinned-images.test.ts`) refuses a tag without a digest. Each runtime stage runs
      `apk upgrade --no-cache`, so Alpine's published fixes do not wait for a new base image; the same test
      requires it (decision 0037, note). Dependabot proposes no major version of an image (Node 25,
      PostgreSQL 19): that is a tech-stack change with its own decision record.
- [x] The API and worker containers run as the `node` user with a read-only file system (`read_only: true`,
      `cap_drop: ALL`, a `/tmp` tmpfs) in `docker-compose.prod.yml`, except the worker's temp folder (its
      own volume, `WORKER_TEMP_DIR`).
- [x] ClamAV signatures update on a schedule (freshclam in the ClamAV container); `check-operations-health`
      reports stale signatures as `operations.clamav-signatures-stale` (P8-BE-12).
- [x] Secret scanning (gitleaks) runs in CI.

## 12. Infrastructure access from the backend

| Component                       | Access                                                              |
| ------------------------------- | ------------------------------------------------------------------- |
| Database users                  | **Two** (P8-BE-17, [BE-0044](./decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)). The API and the worker connect as `zappyo_app`: rows of every table (`SELECT`, `INSERT`, `UPDATE`, `DELETE`), sequences, functions and temporary tables; no `CREATE`, `ALTER`, `DROP` or `TRUNCATE`, nothing on `_prisma_migrations`, owner of nothing; the two analytics partition functions run with their owner's rights. The owner `zappyo` (a superuser, made by the postgres image) is used only by the migrate step, which creates or resets `zappyo_app` after every `prisma migrate deploy`, and by the backup and the restore. Development and the integration tests use the owner alone |
| API storage key                 | Read and write on the three buckets, owner of none (Garage grants per bucket, not per key prefix; BE-0036); the code keeps to its own prefixes |
| Worker storage key              | Read and write on the three buckets, owner of none (BE-0036)        |
| Proxy                           | No key: it reads the games and media buckets through Garage's website endpoint; quarantine has no website access |
| Backup storage key              | Games and media read and write (copy out, restore); never quarantine (decision 0033) |
| Redis                           | Password protected, private network only                            |
| Postgres, Redis, Garage, ClamAV | Never exposed to the internet                                       |

## 13. Phase 8 review list

Status at 2026-12-17; the details and findings are in the steps of
[the Phase 8 plan](./plans/phase-8-production-hardening.md).

- [x] Walk every route: schema, permission, rate limit, error codes. Automated (P8-BE-01):
      `route-catalogue.test.ts` and `route-contracts.test.ts` run on every pull request.
- [ ] Try each malicious archive fixture against the real pipeline. **Done locally** with the new fixtures
      (P8-BE-02); the run on the staging stack is **blocked** (no staging server).
- [ ] Try to reach a draft build, a quarantined file and `/internal/*` from outside. **Done** against the
      production stack on a test machine (`tests/outside-access`, `pnpm prod:check`, BE-0037, P8-BE-03); the
      run against the real server is **blocked**.
- [x] Try admin routes with a player session and with no CSRF token:
      `test/integration/admin-route-guard.integration.test.ts` (every admin route) and
      `player-access.outside.test.ts`.
- [ ] Check logs for secrets and personal data. **Done locally** (`pnpm logs:scan`, section 14; P8-BE-04);
      the scan of a full run on staging is **blocked**.
- [ ] Rotate `ENCRYPTION_KEY` and session secrets once as a drill. **Done locally** for `ENCRYPTION_KEY`
      (`reencrypt-secrets`, section 5); there are no separate session secrets. The drill on staging for the
      shared secrets and storage keys is **blocked** (P8-BE-04).
- [x] Record findings and fixes in the Phase 8 plan.

## 14. What the logs may hold

Logs are JSON lines from Pino (`apps/api/src/common/logger/`, `apps/worker/src/common/logger/`).

- Values under the keys `authorization`, `cookie`, `set-cookie`, `password`, `token`, `secret` and `totpCode`
  are replaced with `[REDACTED]` at any depth up to four levels (`REDACTED_KEYS`).
- The request log keeps the method, the path **without** its query string and the host
  (`common/logger/request-log.ts`, P8-BE-04). Fastify's own version logged the client's IP address and port
  and the whole URL, so a query string such as a preview link's `?token=` would have reached the log; the
  request id on every line is enough to follow one request.
- Email addresses: no code logs one (section 1, "Email"; the worker's log transport writes subject and text
  only). They are not redacted by key, because an address can sit under any key; the log scan below finds one
  that slips in. Nothing else personal is logged: ids, not names.
- **The log scan** (P8-BE-04): `pnpm logs:scan <file>…` (`scripts/log-scan.ts`, rules in
  `scripts/src/log-scan/`) reads log files and reports, masked, any password, token, cookie, authorization
  header, signed storage URL, private key, JWT, secret in a query string, value of the environment's own
  secrets (the secret variables, the server file's `POSTGRES_PASSWORD`, `POSTGRES_APP_PASSWORD` and
  `REDIS_PASSWORD` among them, and the passwords inside `*_URL` values), email address (the `EMAIL_FROM`
  address aside) and client IP address (public addresses anywhere; `remoteAddress`-style fields whatever
  their value). It exits `1` on a finding. Run it over the API and worker logs after a release on staging.
  Run on 2026-12-17 over a local run of scenarios 01, 04, 05, 08, 16, 17, 21 and 22: the first capture had
  Fastify's request log with the client address (fixed above); after the fix, no findings.

## 15. Request limits and timeouts

Every limit is set on purpose (P8-BE-07), not left to a library default.

**Request bodies** (`apps/api/src/common/http/request-limits.ts`): `413 PAYLOAD_TOO_LARGE` above the limit.

| Routes                           | Limit                              | Why                                                                                            |
| -------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| Public `/v1/…` and `/internal/…` | 1 MiB (`bodyLimit` in `Fastify()`) | The largest form or list is far below it                                                       |
| `POST /v1/analytics/events`      | 64 KiB (its own)                   | A batch of at most 20 small events                                                             |
| `/v1/admin/…`                    | 4 MiB                              | A blog post: 200,000 characters of HTML plus 400,000 of editor JSON, up to 3 bytes a character |
| `POST /v1/admin/upload-sessions` | 16 MiB                             | A folder manifest: 20,000 files with paths up to 800 bytes; a larger folder goes up as a ZIP   |

Files never pass through the API: they go straight to storage with signed URLs.

**Server timeouts** (`SERVER_TIMEOUTS`): the whole request must arrive within 30 seconds (`requestTimeout`),
an idle connection is closed after 2 minutes (`connectionTimeout`), and an idle keep-alive connection is kept
72 seconds (`keepAliveTimeout`), longer than the usual 60-second upstream keep-alive of a proxy, so a proxy
that reuses connections never sends on one the API is closing (our nginx opens one per request today). Handlers
have no timeout of their own; everything they wait on has one:

| What                                                      | Timeout                                                                                                                                                                                                           | Where                                    |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| PostgreSQL statement                                      | 30 s (`statement_timeout`); a cancelled statement, a full pool or a database that cannot be reached is a clean `503 SERVICE_UNAVAILABLE` with `Retry-After: 5` (`isDatabaseUnavailableError`, `@zappyo/database`) | `packages/database/src/client.ts`        |
| A free pooled connection                                  | 5 s                                                                                                                                                                                                               | same                                     |
| API Redis connect / command                               | 2 s / 2 s                                                                                                                                                                                                         | `apps/api/src/common/cache/redis.ts`     |
| Adding a job (API)                                        | 3 s                                                                                                                                                                                                               | `common/queues/job-producer.ts`          |
| Reading the queues for the system views                   | 5 s                                                                                                                                                                                                               | `common/queues/queue-inspector.ts`       |
| Storage (S3) connect / request                            | 5 s / 60 s                                                                                                                                                                                                        | `packages/storage`                       |
| Bot check (Turnstile)                                     | 3 s                                                                                                                                                                                                               | `common/bot-check/`                      |
| External game URL check                                   | 10 s for the whole request, redirects included                                                                                                                                                                    | `common/http/safe-fetch.ts`              |
| Readiness checks                                          | 2 s each                                                                                                                                                                                                          | `modules/health/`                        |
| Worker → API internal call                                | 60 s                                                                                                                                                                                                              | `apps/worker/src/common/internal-api.ts` |
| Worker → website cache refresh                            | 15 s                                                                                                                                                                                                              | `apps/worker/src/common/website.ts`      |
| Worker SMTP connect / greeting / any answer               | 10 s / 10 s / 60 s (Nodemailer waits up to 10 minutes by default)                                                                                                                                                 | `apps/worker/src/email/transport.ts`     |
| Worker Redis (analytics buffer, health) connect / command | 5 s / 5 s; BullMQ's own connections wait on blocking commands by design and keep the defaults                                                                                                                     | `apps/worker/src/common/services.ts`     |
| ClamAV scan                                               | 10 minutes per build                                                                                                                                                                                              | `security-scanning/clamav-client.ts`     |
| Every job                                                 | its own `timeoutMs` (kyp/backend/jobs-and-worker.md section 4)                                                                                                                                                    | `define-job.ts`                          |

**Database connections.** Each API process has a pool of `DATABASE_POOL_MAX` (default 10) connections, each
worker process the same, and a script (`reencrypt-secrets`, `run-job`) one or a few. At launch: 1 API + 1
worker = 20, plus a migration or a script = about 25, against PostgreSQL's default `max_connections` of 100
(3 reserved for superusers). A second API replica or worker adds 10 each; stay under 80 in total, raising
`max_connections` (and the server's memory) before adding more. Queue concurrency per worker: `game-processing`
2, `media-processing` 4, `email` 5, `analytics` 1, `maintenance` 2 (`WORKER_CONCURRENCY_*`), 14 jobs at most,
which share the worker's 10 connections; a job waits up to 5 s for one.

Tests: `request-limits.test.ts` (each group's limit, the server timeouts), the admin and upload-manifest limits
in `uploads.routes.integration.test.ts`, `database-unavailable.integration.test.ts` (a statement past its
timeout and a read waiting on a locked table both answer `503` within the timeout),
`safe-fetch.integration.test.ts` (a site that never answers is given up at the timeout), the worker's
`website.test.ts` and `transport.test.ts` (a website and a mail server that never answer).
