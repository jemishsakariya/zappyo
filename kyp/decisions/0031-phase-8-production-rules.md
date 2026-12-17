# 0031 — Phase 8 production rules

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Phase** | 8 (P8-PL-01) |
| **Related** | [0010](./0010-single-server-docker-compose-at-launch.md), [0011](./0011-monitoring-and-ad-reports-come-later.md), [0016](./0016-game-hosts-under-play-zappyo-games.md), [0024](./0024-lighthouse-report-and-demo-catalogue.md), [0029](./0029-cloudflare-turnstile-for-public-forms.md), [deployment.md](../deployment.md), [plans/phase-8-production-hardening.md](../plans/phase-8-production-hardening.md) |

## Context

Phase 8 makes Zappyo live and safe to run. Its plans were checked against the code after Phase 7
(P7-PL-04), which left eleven owner questions and a list of team choices open. The owner answered four of
them on 2026-12-17. This record writes those answers down, settles the team choices so every area builds the
same thing, and sorts the `Blocked` items of earlier phases into what launches and what does not.

## Decision

### 1. The owner's answers (2026-12-17)

| Question | Answer |
|---|---|
| Hosting provider | **Not decided yet.** Everything is written for a plain Ubuntu server, so the provider changes only the step that creates the server. |
| Staging | **The same server**, as a separate Docker Compose project with its own data, network, ports and host names. |
| Error tracking | **Hosted Sentry.** No personal data or secrets are sent (section 5). |
| Uptime checks | **Decided later**, before launch. The health routes and the alert checks are built now; the outside checker is chosen at P8-PL-02. |

Still open (P8-PL-02): whether the domain is registered and who holds its DNS, the Cloudflare plan and the
admin host's protection, where off-server backups live, where alerts go and to whom, the production keys
(Turnstile, Gmail, the Cloudflare purge token, the Sentry project), a monthly budget, the traffic level the
load test must prove, the branch rule on `main`, and a second person for the runbooks.

### 2. Building without the server

Every step that can be built and tested on our machines is built now. The steps that need the real server,
Cloudflare or the owner's accounts (P8-PL-03's run on a throwaway server, P8-PL-05's configuration, the
deploy jobs' first real run, P8-PL-12's rehearsal, P8-PL-13) are written and tested as far as they can be,
then wait in the Blocked list. "Production-like" means the release images in `docker-compose.prod.yml` on a
CI runner or a local machine, with a test certificate made at run time.

### 3. Team choices

| Choice | Decision |
|---|---|
| Staging and the scenarios | All 23 scenarios run in CI against the **release images** in the production Compose stack started with **test settings** (`BOT_CHECK_MODE=test`, `ANALYTICS_TEST_TRAFFIC=allow`, Mailpit, a test certificate). Staging gets a **read-only smoke set** that needs no test switch. |
| Migrations and the seed | A fifth image, **`migrate`**, holds `packages/database` with the Prisma CLI and `prisma/migrations`. Compose runs it as a one-off service before the API and worker start (`service_completed_successfully`); the deploy runs it before switching. The API and worker images then drop the Prisma CLI. |
| Image registry | **GitHub Container Registry** (`ghcr.io`), private, pushed by CI with the workflow's own token. |
| Image scanner | **Trivy** in CI; high and critical findings fail the job, unless a finding is listed with a reason in `.trivyignore`. |
| Load-test tool | **k6**, scripts in `tests/load/`. |
| Backup tools | PostgreSQL: `pg_dump` (custom format) encrypted with **age** before it leaves the server. Garage buckets: **rclone** sync to the off-server store, with deleted and changed files moved to a dated folder kept 30 days. Both run from one backup container on a schedule. |
| Upload host | `uploads.zappyo.games` (staging: `uploads.staging.zappyo.games`). |
| Redis in production | A password (`REDIS_PASSWORD`, in `REDIS_URL`), `appendonly yes` with `appendfsync everysec`, `maxmemory-policy noeviction` (queues must never be evicted). |
| Metrics and alerts | No metrics server at launch. A worker job, **`check-operations-health`**, every 5 minutes reads what the System routes read (queue length, oldest waiting job, failed jobs, failed builds), free disk, the newest backup's age and the certificate's expiry, and reports each breach to Sentry as an event with a fixed name. Sentry's alert rules send the message. Uptime is the outside checker of section 1. |
| CSP reports | The website's policy reports to **our own** `POST /v1/security/csp-reports`. The API keeps only the directive, the blocked host and the page path (no query string, no IP), logs it and counts it in Sentry. Visitors' browsers never send reports to a third party. |
| JavaScript budget | Measured first in P8-FE-02. The shared budget is cut to fit, or a new budget is recorded in a website decision. |
| Rotating `ENCRYPTION_KEY` | The IP hashes and the anonymous voters' hashes move to their own key, **`HASH_KEY`**, which is never rotated (rotating it only resets rate-limit history and lets anonymous visitors vote again). Preview tokens stay derived from `ENCRYPTION_KEY`: a rotation ends open previews, which is accepted. |
| Runbooks | One file, [`kyp/runbooks.md`](../runbooks.md), linked from [deployment.md](../deployment.md). P8-PL-12 and P8-BE-13 both write into it. |
| Kyp link check | One script for all of `kyp/` (`pnpm kyp:check-links`), run in CI, for P8-BE-14 and P8-FE-10. |

### 4. Earlier Blocked items: what launches

| Item | Launch |
|---|---|
| The branch rule on `main` (Phase 1) | **Needed before the first production deploy**; the owner sets it on GitHub. |
| A Construct build; a Unity build with the decompression fallback (Phase 2) | **Launch without.** Those engines are listed as "not yet verified" on `/submit-game` and in the docs. |
| The Rich Results check of the structured data (P4-FE-03) | **Needed before launch**; the owner runs it in a browser. |
| Real ads, the consent tool, ad reports (Phases 5 and 7) | **Launch without.** Ads stay off until the providers approve the live site; the site is built to switch them on later. |
| Real email through Gmail (Phase 6) | **Needed before launch**: sign-in emails, submissions and password resets depend on it. |
| The per-region consent rule (P7-BE-03) and the legal review of the policy pages | **Needed before launch**: the policy pages are published only after the legal review. |

### 5. What leaves the server for Sentry

- Only errors and the alert events of section 3; no performance tracing and no session replay.
- Before sending, a shared scrubber removes cookies, `authorization` and every header not on a short list,
  query strings, request bodies, email addresses, IP addresses, and every key the logger redacts. Sentry's
  own IP collection is off (`sendDefaultPii: false`).
- Each event carries the release (the image's commit), the environment, and the request id or job id.
- With no `SENTRY_DSN` set nothing is sent; this is the default for local runs and tests.
- The website loads the browser SDK only after consent, because Sentry's browser SDK can keep identifiers.
- Source maps go to Sentry from CI only; they are never served to the public.

## Consequences

- Phase 8's code can be built and tested now; the run on real servers waits for the owner's accounts.
- Five tools join [tech-stack.md](../tech-stack.md): GitHub Container Registry, Trivy, k6, age and rclone,
  plus Sentry, which was already planned.
- Existing local IP and voter hashes change once when `HASH_KEY` is introduced; there is no production data,
  so nothing is lost.
- Alerts depend on Sentry being reachable; the outside uptime checker covers the case where the whole
  server is down.
