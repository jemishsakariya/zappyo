# Backend Testing

How the backend is tested. It adds detail to [../testing.md](../testing.md). Tools: **Vitest** for unit and
integration tests, **Playwright** for end-to-end tests (those live in `tests/e2e` and are described in the
root doc).

> **Status:** built in Phase 1 and verified on 2026-12-05, checked again at the final docs pass (P8-BE-14,
> 2026-12-17): the commands below are real, CI runs them (`.github/workflows/ci.yml`), and the coverage floors
> of section 5 are enforced. Update this file if a script name changes.

## 1. Two kinds of backend test

| | Unit test | Integration test |
|---|---|---|
| Tests | One function or one service in isolation | A route, a job or a package against real services |
| Real database, Redis, storage? | No | **Yes** — real PostgreSQL, Redis and Garage in Docker |
| Speed | Milliseconds | Slower; still seconds |
| File name | `<name>.test.ts` next to the code | `<name>.integration.test.ts` next to the code (for example `games.routes.integration.test.ts`), or under `test/integration/` |
| Use for | Rules, calculations, parsers, validators, mappers, state tables | HTTP behaviour, permissions, queries, transactions, jobs, storage |

We do not mock the database, Redis or storage in integration tests. Mocks hide exactly the bugs these tests
exist to catch (wrong query, missing index constraint, wrong header on a stored file).

What we **do** replace:

| Dependency | Replaced by |
|---|---|
| SMTP | A capture transport that records sent emails: `captureEmails()` in the worker; in the API, `buildTestApp()` keeps every queued email in `testApp.emails`. The real SMTP path is tested against Mailpit, the local mail catcher (`apps/worker/src/email/mailpit.integration.test.ts`, P6-PL-02) |
| ClamAV | The real daemon in CI for the pipeline tests (using the standard EICAR test file); a fake client in unit tests |
| Website revalidate endpoint | A tiny local HTTP server that records calls |
| Bot-check verifier | Test mode (`BOT_CHECK_MODE=test`): never calls Cloudflare and accepts only `XXXX.DUMMY.TOKEN.XXXX` ([security.md](./security.md) section 2) |
| Clock | Vitest fake timers, for expiry, lockout and scheduling |
| External game URLs | A local HTTPS site that returns chosen headers (`test/helpers/local-https-site.ts`): its certificate is made with `openssl` at test time in a temporary folder, and `buildTestApp({ externalFetch })` resolves `games.test` to it while every other private address stays refused |

## 2. Test infrastructure

- Integration tests use the same `docker-compose.yml` services as development: PostgreSQL, Redis, Garage,
  ClamAV (since P2-PL-03; its signature database comes with the image and is not updated locally or in
  CI) and the proxy. The proxy's own tests start a second proxy container against a stub of the API
  checks (`infrastructure/proxy/test/`). They use the separate `zappyo_test` database (`DATABASE_TEST_URL`), which the
  PostgreSQL container creates on first start.
- Before the suite: migrations are applied to the test database (from the migration files, never
  `db push`), and the three buckets are created by the same idempotent bootstrap as `pnpm storage:bootstrap`.
- Isolation: each package's Vitest global setup (`test/global-setup.ts`) builds a template database
  `zappyo_test_<suite>` from the migrations. Each test file calls `useTestDatabase()`
  (`apps/api/test/helpers/test-database.ts`), which copies the template into a private database
  (`CREATE DATABASE … TEMPLATE …`, a fraction of a second) and drops it afterwards. Redis: `useTestRedis()`
  (`apps/api/test/helpers/test-redis.ts`) gives the file a client and its own key scope and deletes the
  file's keys afterwards; `flush()` deletes them during a test, to check what survives a Redis restart. `buildTestApp()` without `redis` uses a client for an address nobody listens on,
  so unit tests see "Redis down". The API caches some public reads in Redis (caching.md section 4): a test
  that changes public data straight in the database, not through the API, calls `forgetCachedReads(redis)`
  (`apps/api/test/helpers/cached-reads.ts`) before reading it back. The worker has the same `useTestDatabase()` (template `zappyo_test_worker`)
  and `useTestQueues()` (`apps/worker/test/helpers/test-worker.ts`): a BullMQ prefix of the file's own, a
  producer that adds jobs the way the API does, `waitForState()`, `captureLogger()` and `captureEmails()`. A worker test that needs the real API over HTTP starts it as a child process with `startApiServer()` (`apps/worker/test/helpers/api-server.ts`: `apps/api/src/main.ts` under `tsx` on a free port, the file's own database, the test run's environment from `inject('processEnvironment')`); only the analytics correctness check does ([BE-0035](./decisions/BE-0035-the-correctness-check-runs-the-real-api.md)). Storage tests write under their own random `uploads/{uuid}/` prefix and delete it
  afterwards. `buildTestApp()` points storage at an address nobody listens on (`UNREACHABLE_STORAGE_ENV`); a
  test that needs the real Garage passes `inject('storageEnv')` as `environment`. Tests can run in parallel and in any order.
  The buckets are shared by every file while each has its own database, so a test never runs a job that
  sweeps a whole bucket: it would delete the files of other files' rows, which its database does not know.
  `cleanup-upload-sessions` is tested in its parts, on the file's own sessions (P2-BE-23).
- Only one run of a package's integration suite at a time: each run's global setup rebuilds the template
  database, and a second run started meanwhile makes the first one's new files fail with "table does not
  exist".
- To prove that a failure half-way through a write leaves nothing behind, a test may add a PostgreSQL trigger
  to its own private database that raises for one row (for example on `audit_logs`, the last write of a
  change) and drop it in `finally` (`games-bulk.routes.integration.test.ts`, P2-BE-24).
- To prove a read sends no query per item (no N+1), a test builds the service on
  `createQueryCountingClient(database.url)` from `@zappyo/database/testing` (it counts Prisma's query events)
  and compares the statement count of a small and a larger answer (`games.public.integration.test.ts`,
  P3-BE-02).
- A test that needs a publishable game uses `createReadyGame(database, { adminUserId, categoryId, … })` from
  `#test/helpers/factories` (a draft with a ready active build and every publish requirement met), then
  publishes it through the API so the counts and checks run as in production (P3-BE-03).
- `buildTestApp()` captures the jobs the app adds in `testApp.jobs` (`{ name, payload }`), so a test checks
  what was queued without Redis queues; pass `jobs` to use another producer.
- Test helpers are imported with the `#test/…` alias (`package.json` `imports`), never with `../../../`.
- `buildTestApp()` creates the real Fastify app with test config. Requests use `app.inject()`, so no network
  port is needed.
- The template database also holds the reference data every environment has (permissions, built-in roles
  and the default settings groups), seeded by the same code as `pnpm db:seed`.
- Factories live in `apps/api/test/helpers/factories/`. Built so far: `createAdminUser(database, { permissions,
  roleKeys, password, isActive })` (default password `TEST_ADMIN_PASSWORD`) and `createRole(database, {
  permissions })`. Test helpers import API code with the `#src/…` alias.
- Helpers: `loginAsAdmin({ permissions })`, `loginAsPlayer()`, and factories (`createGame()`,
  `createReadyBuild()`, `createCategory()` …) that insert valid rows with sensible defaults.
- Jobs are tested by calling the job handler directly with a payload, and also once through a real queue to
  prove the wiring.

## 3. Fixtures

Stored in `tests/fixtures/` (shared with end-to-end tests). Fixtures are small and, where they are
generated, built by a script so nobody commits a hand-made mystery file.

**How to use them.** `tests/fixtures` is the workspace package `@zappyo/test-fixtures` (add it as a
`devDependency`; only test code imports it). `fixturePath('evil-zip-bomb.zip')` returns the absolute path of
a fixture, writing it into the git-ignored `tests/fixtures/generated/` the first time a process asks;
`fixtureBytes(name)` returns an archive's bytes without touching the disk. `FIXTURES[name].expected` says what
the pipeline must make of it with the default limits (`status`, and for a failure `code` and `stage`), so a
pipeline test reads its expectation from the catalogue instead of repeating it. `createZip(entries)` makes a
one-off archive for a test that needs something the catalogue does not have. `pnpm fixtures` writes every
fixture so a person can open them. The self-check tests in `tests/fixtures/src/fixtures.test.ts` prove each
fixture has the property it exists for.

`HOSTILE_RICH_TEXT` (P4-PL-02) is the one list of hostile rich-text inputs (script tags, event handlers,
`javascript:` links in disguise, style injection, malformed and oversized HTML), each with what must survive
(`mustKeep`). `findUnsafeRichText(html)` lists what is still dangerous in a cleaned result. Every sanitiser
test, and every test that saves rich text through an API route, runs the whole set.

**Good builds**

| Fixture | Purpose |
|---|---|
| `html5-minimal.zip` | `index.html` + one script + one image. The fastest happy path. |
| `html5-nested-root.zip` | Everything inside one top-level folder |
| `html5-no-index.zip` | Two HTML files, no `index.html` → `FAILED` — `ENTRY_POINT_NOT_FOUND`; the admin chooses one |
| `game-header-samples.zip` | The minimal game plus one sample of every file type in the header table, real Brotli and gzip files included (`gameHeaderSamples()`, P2-PL-04) |
| `html5-with-os-leftovers.zip` | The minimal game plus `__MACOSX/` and `.DS_Store`, which are skipped silently |
| `example-phaser-sdk.zip`, `example-phaser-plain.zip` | The Phaser example game, with and without the SDK (built from `packages/game-sdk/examples`, P2-FE-12). Detected as `PHASER` |
| The Unity sample (`unitySamplePath()`) | Open-source sample (decision 0023): the published Unity 6 WebGL 2 build of `JohannesDeml/UnityWebGL-LoadingTest` (MIT), Brotli, no decompression fallback, 8 files, downloaded from its author's site and checked against pinned hashes into `generated/unity/` on first use; `pnpm unity-sample` fetches it by hand. Detected as `UNITY_WEBGL`; its `.br` files are stored with `Content-Encoding: br` |
| The Unity sample's Gzip and uncompressed variants (`unitySamplePath('gzip' \| 'uncompressed')`) | Re-packed from the Brotli sample (decision 0023): its `.br` files decompressed (pinned hashes) and written as `.gz` or with no suffix, `index.html` loading the new names. Not Unity exports. Detected as `UNITY_WEBGL`; `.gz` files stored with `Content-Encoding: gzip`, uncompressed ones with none |
| `unity-fallback.zip` | A real small Unity WebGL export with the decompression fallback (`.unityweb`): not made, so this mode is not verified (no open-source build exists, and one cannot be re-packed); the owner chose to launch with the open-source samples and may send a build later ([decision 0038](../decisions/0038-owner-launch-answers.md) point 14) |
| `sample-threejs-cubes.zip`, `sample-playcanvas-orbs.zip` | Open-source engine samples (decision 0023): small games of ours in `tests/fixtures/samples/`, with Three.js and the PlayCanvas engine copied in from their npm packages. Detected as `THREEJS` and `PLAYCANVAS` |
| `sample-threaded-worker.zip` | Our threaded test game (`tests/fixtures/samples/threaded-worker/`, P8-FE-12): a page and a same-origin worker sharing a `SharedArrayBuffer` through `Atomics`, no third-party code. It reports whether it is cross-origin isolated and the worker's answer (`42`) on the page and by a request to its own host (`report?…`). Played with the cross-origin isolation option on and off in `tests/e2e/real-builds/cross-origin-isolation.spec.ts` |
| The Godot sample (`godotSamplePath()`) | The official Godot "Pong" demo (MIT), exported by the Godot 4.8 editor, which the fixture code downloads from the Godot release on GitHub and checks against pinned hashes (Linux x86-64 only; `GODOT_SAMPLE_SUPPORTED`). Built into `generated/godot/` on first use (about 15 seconds), reused after; `pnpm godot-sample` builds it by hand. Detected as `GODOT` |
| A Construct build | None, so Construct is not verified: its runtime is not open source, so there is no sample; the owner chose to launch with the open-source samples and may send a build later (decision 0038 point 14) |
| `folder-upload` | The minimal game as a folder tree, for the folder-upload path |
| `example-canvas-sdk.zip`, `example-canvas-plain.zip` | The HTML5 Canvas example game with and without the Zappyo SDK (P2-FE-12). The SDK one gets `LIFECYCLE` suggested |

Real engine builds must come from the owner or be exported by us with the real engine. **A hand-made folder
that only imitates Unity's file names is allowed for detection unit tests, but never counts as proof that the
engine works.**

**Malicious and broken archives** (generated by `scripts/` so they contain nothing dangerous)

| Fixture | Must be |
|---|---|
| `evil-path-traversal.zip` (`../../etc/passwd`) | `REJECTED` — `UNSAFE_PATH` |
| `evil-absolute-path.zip`, `evil-drive-letter.zip` | `REJECTED` — `UNSAFE_PATH` |
| `evil-backslash-path.zip` | `REJECTED` — `UNSAFE_PATH` |
| `evil-symlink.zip` | `REJECTED` — `UNSAFE_PATH` |
| `evil-zip-bomb.zip` (tiny file, huge output) | `REJECTED` — `ZIP_BOMB_SUSPECTED` |
| `evil-lying-sizes.zip` (directory says 1 KB, data inflates to 4 MB) | `REJECTED` — `ZIP_BOMB_SUSPECTED`, during extraction |
| `evil-too-many-files.zip` | `REJECTED` — `TOO_MANY_FILES` |
| `evil-duplicate-paths.zip`, `evil-duplicate-paths-case.zip` (`js/game.js` and `JS/Game.js`) | `REJECTED` — `UNSAFE_PATH` |
| `evil-php-inside.zip`, `evil-exe-renamed.zip` | `REJECTED` — `UNSAFE_FILE_TYPE` |
| `evil-eicar.zip` (the harmless standard antivirus test file) | `REJECTED` — `MALWARE_DETECTED` |
| `evil-nested-zip-only.zip` | `REJECTED` — `UNSAFE_FILE_TYPE` |
| `evil-deep-nesting.zip` (a file 400 folders deep), `evil-huge-file-name.zip` (a 60,000-byte name) | `REJECTED` — `UNSAFE_PATH` (P8-BE-02) |
| `polyglot-image-zip.zip`, `polyglot-html-zip.zip` (a PNG image or a web page with a readable ZIP behind it) | `FAILED` — `INVALID_ARCHIVE`: data in front of the archive (P8-BE-02) |
| `broken-truncated.zip`, `not-a-zip.zip`, `encrypted.zip` | `FAILED` — `INVALID_ARCHIVE` |
| `raw-unity-project.zip` (Assets/, ProjectSettings/) | `FAILED` — `UNSUPPORTED_BUILD` with a helpful message |

## 4. What every module must cover

For **each route**:

- [ ] Happy path returns the documented shape and status.
- [ ] Validation failure → `400 VALIDATION_ERROR` with details.
- [ ] Not found → `404`.
- [ ] Admin routes: no session → `401`; session without the permission → `403`; pending two-factor session → `401`.
- [ ] Public routes: unpublished data → `404`; response contains no internal fields.
- [ ] State-changing routes: missing CSRF token or wrong `Origin` → `403`.
- [ ] Lists: pagination meta is right; unknown sort field → `400`.

Four generic tests walk **every registered route**, so a new route is covered without a new test (P8-BE-01):

- `test/integration/admin-route-guard.integration.test.ts`: every admin route refuses a caller without a
  session (`401`), a session before two-factor (`401 TOTP_REQUIRED`) and a session without the route's
  permission (`403`).
- `src/route-catalogue.test.ts`: the registered routes, the OpenAPI document and the route rows of
  [api-design.md](./api-design.md) are the same list, both ways; each admin row names the route's
  permission and each row names the route's rate-limit bucket (and no other); every bucket is used; every
  error code is named in an API document.
- `src/route-contracts.test.ts`: every request body is strict at every level, every public read declares
  its response, and no response schema can carry a secret, a hash, a storage key, a raw address or, on a
  public route, an admin-only field or a database `id` outside a short list with reasons. Answers are
  serialised through their Zod schema, so the schema is the whole answer.
- The route list comes from `app.registeredRoutes` (`common/http/route-list.ts`).

Phase 8 hardening tests (P8-BE-04, P8-BE-07; kyp/backend/security.md sections 5, 14 and 15):

- `src/secret-rotation/reencrypt-secrets.integration.test.ts`: values on the old key move to the new one,
  admins sign in with two-factor before, during and after, `updated_at` stays, a second run changes nothing,
  and a value no configured key can read stops the run with nothing changed.
- `src/common/logger/request-log.test.ts`: the request log holds no client address and no query string.
- `src/common/http/request-limits.test.ts` and the two limit tests in `uploads.routes.integration.test.ts`:
  each route group's body limit and the server timeouts.
- `src/common/errors/database-unavailable.integration.test.ts`: a statement past its timeout, and a read
  waiting on a locked table, answer a clean `503` within the timeout.
- `safe-fetch.integration.test.ts`, and the worker's `website.test.ts` and `transport.test.ts`: a site, the
  website and a mail server that take the connection and never answer are given up at the timeout.
- `scripts/src/log-scan/log-scan.test.ts`: the log scan's rules, on clean and leaking lines.

The runbooks are checked against the code (P8-BE-13): `apps/api/src/runbooks.test.ts` (every API route
[kyp/runbooks.md](../runbooks.md) names is registered, with its method), `apps/worker/src/runbooks.test.ts`
(every `run-job` name is a repeatable job) and `scripts/src/runbooks/runbooks.test.ts` (every admin screen
it names is a page of the admin panel).

For **each service**:

- [ ] Every business rule has a unit test for the allowed and the refused case.
- [ ] Every state transition table is tested, including moves that must be refused.
- [ ] Concurrency-sensitive actions have a test that runs two calls at once and checks only one wins.

For **each job**:

- [ ] Running it twice gives the same result.
- [ ] A recoverable error is retried; a permanent error is saved on the record.
- [ ] Bad payload is refused.

### Module-specific must-haves

| Module | Must be covered |
|---|---|
| `admin-auth` | Login, lockout timing, two-factor on/off, verify and replay, recovery code single use, session expiry and revocation, password reset single use, token rotation |
| `admin-users` | Role changes end sessions; last Super Admin cannot be removed; permission guard on every route (one generic test walks all admin routes) |
| `uploads` | Limits enforced before signing; only the owner can sign or complete; size and checksum mismatch refused; expiry and cleanup |
| `game-builds` / pipeline | Every fixture in section 3 ends in the expected status and error code; resume after a simulated crash at each stage; cancel; correct `Content-Type`, `Content-Encoding` and `Cache-Control` on stored Unity files; preview token valid, expired, wrong build, wrong host |
| `games` | Publish rules (each missing requirement); state transitions; two publishes at once; slug uniqueness and automatic redirect; soft delete and restore; activate and rollback are atomic |
| `categories`, `tags` | Tree rules (depth, cycles); delete with games refused; merge moves games and creates a redirect; counts stay right |
| `media` | Variants created; non-image refused; in-use asset cannot be deleted |
| `search` | Ranking order, typo tolerance for suggestions, unpublished games never returned |
| `player-auth`, `player-library` | Registration off → refused; email verification; a player can never read or write another player's data; one rating per voter; favorites sync merges without duplicates; vote counters right under requests at once; an anonymous vote joins the account after login; saved progress only for games with the capability, within the size limit, read by its owner only; account deletion removes every row of the player, lowers the counters, ends every session and frees the email. Factory `createPlayerUser` and helper `test/helpers/player-requests.ts` (`PLAYER_COOKIE`, `playerWriteHeaders`, `WEB_ORIGIN_HEADER`) |
| `seo` | Redirect loops and chains refused; sitemap contains only indexable published items and updates after publish, unpublish, delete and slug change |
| `pages`, `blogs` | Sanitiser strips scripts and event attributes (a list of attack strings); revisions and restore; scheduled publishing fires at the right time |
| `advertisements` | Public ad config never contains secrets; disabled provider or placement is absent; emergency off switch empties the config; `ads.txt` validation; campaign date windows |
| `submissions` | Full workflow transitions; email verification; approval never publishes; convert creates a draft; duplicates detected; rate limits |
| `contact`, `game-reports` | Validation, rate limit, bot check required, status workflow |
| `analytics` | See [analytics.md](./analytics.md) section 10 |
| `settings` | Group schemas; secrets never returned; public endpoint exposes only allowlisted keys |
| `audit-logs` | Entries written inside the same transaction; secrets removed from details |
| `storage` package | Every function against real Garage; headers round-trip; signed URL allows only its one action |
| Cache | See [caching.md](./caching.md) section 9 |

## 5. Coverage targets

Coverage is a signal, not a goal. Targets:

| Code | Line coverage target |
|---|---|
| Security-critical code: ZIP safety, auth, permission guard, sanitiser, token signing, safe fetch | 95% or more, with every branch that refuses something tested |
| Services and jobs | 85% or more |
| Repositories and routes | Covered through integration tests; no separate target |

CI fails if security-critical code drops below its target. As built: `apps/api/vitest.coverage.config.ts`
holds 95% on sign-in and sessions (`src/modules/admin-auth/`), the permission guard and CSRF
(`src/common/auth/`), the crypto helpers (`src/common/crypto/`), and the preview tokens and proxy checks
(`src/modules/game-builds/preview-token.ts`, `origin-check.*.ts`, `game-document-headers.ts`, P2-BE-19),
safe fetch of external addresses (`src/common/http/safe-fetch.ts`) and the rich-text sanitiser
(`src/common/html/`), and 80% on the rest; `apps/worker/vitest.coverage.config.ts` holds 95% on the ZIP
safety code (`src/game-processing/zip-safety/`, `stages/extract.ts`, `stages/file-check.ts`). Run them with
`pnpm --filter @zappyo/api test:coverage` and `pnpm --filter @zappyo/worker test:coverage` (they need the
Docker services). Per-branch coverage of refusals is checked by review, not by a number. Measured on
2026-12-14: safe fetch 100% of lines (91% before its connection tests were added), the sanitiser 100%, the
archive check 100%, extraction 97.7% (its one untested line is a second guard behind the path check, which
refuses such a path first) and the file check 100%.

## 6. How to run

Script names are fixed in Phase 1 and recorded in [../getting-started.md](../getting-started.md).

| Command | Runs |
|---|---|
| `pnpm test` | Every unit test, through Turborepo (no Docker needed) |
| `pnpm test:integration` | Every integration test, through Turborepo (needs `docker compose up -d`) |
| `pnpm --filter @zappyo/api test` | API unit tests. Tests that build the app and call it with `app.inject()` but need no database, Redis or storage are unit tests |
| `pnpm --filter @zappyo/api test:integration` | API integration tests (`*.integration.test.ts`) |
| `pnpm --filter @zappyo/worker test` | Worker unit tests |
| `pnpm --filter @zappyo/worker test:integration` | Worker integration tests (real PostgreSQL, Redis, Garage, ClamAV and Mailpit; some start the real API) |
| `pnpm --filter @zappyo/storage test` | Storage unit tests (config, keys, public URLs, errors, the file-column guard) |
| `pnpm --filter @zappyo/storage test:integration` | Storage package tests against Garage |
| `pnpm --filter @zappyo/api test -- games` | Tests whose path matches `games` |

CI runs lint, type-check, unit tests, then integration tests with the service containers, on every pull
request. A pull request cannot merge with a failing or skipped test.

## 7. Rules

- A plan step lists its tests; the step is done when they pass ([../plans/README.md](../plans/README.md)).
- A bug fix starts with a test that fails because of the bug.
- Test names describe behaviour: `it('refuses to activate a build that belongs to another game')`.
- No test depends on another test, on test order, on the real clock or on the internet.
- Never skip or delete a failing test to make CI green. Fix the code or fix the test.
- Engine support is "verified" only after a real build of that engine passes the pipeline and plays in a
  browser. Record it in the table at the end of [game-pipeline.md](./game-pipeline.md).
