# Decisions

Every important technical decision is written down here, one file per decision. This is how a person who
joins later learns **why** the project is the way it is, without guessing.

## When to write a decision record

Write one when you:

- choose one tool, library or service over another;
- choose an approach that would be costly to change later (data model, auth, storage, URL structure, isolation);
- deliberately do **not** do something the spec asks for, or postpone it;
- change or reverse an earlier decision.

Do not write one for small choices that are easy to change (a variable name, a helper function).

## Where it goes

| The decision affects… | Folder | File name |
|---|---|---|
| More than one area, or the whole project | `kyp/decisions/` | `NNNN-short-title.md` |
| Backend only | `kyp/backend/decisions/` | `BE-NNNN-short-title.md` |
| Frontend only | `kyp/frontend/decisions/` | `FE-NNNN-short-title.md` |
| Admin panel only | `kyp/adminpanel/decisions/` | `AD-NNNN-short-title.md` |

Numbers go up by one and are never reused.

## Status values

| Status | Meaning |
|---|---|
| `Proposed` | Written by the team, not yet confirmed by the owner. We build on it as the working default; the owner can change it. It should be confirmed before the phase that depends on it starts. |
| `Accepted` | Confirmed. Follow it. |
| `Superseded by NNNN` | Replaced by a newer decision. Kept for history; do not follow it. |
| `Rejected` | Considered and turned down. Kept so nobody proposes it again without new reasons. |

**Never edit the meaning of an accepted decision.** To change it, write a new record and mark the old one
`Superseded by NNNN`.

## Index — project-wide decisions

| # | Decision | Status |
|---|---|---|
| [0001](./0001-tech-stack-sheet-is-source-of-truth.md) | The tech stack sheet is the source of truth for technology | Accepted |
| [0002](./0002-modular-monolith-in-a-monorepo.md) | Build a modular monolith inside one monorepo | Accepted |
| [0003](./0003-fastify-instead-of-nestjs.md) | Use Fastify 5 instead of NestJS for the API | Accepted |
| [0004](./0004-garage-storage-with-keys-only.md) | Store files in self-hosted Garage and keep only storage keys in the database | Accepted |
| [0005](./0005-game-isolation-subdomain-per-game.md) | Serve every game from its own subdomain on a separate game domain | Superseded by 0016 |
| [0006](./0006-zod-schemas-are-the-single-contract.md) | Zod schemas are the single contract; no separate shared-types package | Accepted |
| [0007](./0007-self-built-session-auth.md) | Build session authentication ourselves | Accepted |
| [0008](./0008-same-origin-api-through-the-proxy.md) | Browsers reach the API through the same origin as the page | Accepted |
| [0009](./0009-postgres-full-text-search-first.md) | Use PostgreSQL full-text search first | Accepted |
| [0010](./0010-single-server-docker-compose-at-launch.md) | Launch on one server with Docker Compose | Accepted |
| [0011](./0011-monitoring-and-ad-reports-come-later.md) | Start with structured logs; add monitoring and ad revenue reports later | Accepted |
| [0012](./0012-kyp-docs-first-workflow.md) | Docs-first workflow: read, plan, code, test, update kyp | Accepted |
| [0013](./0013-uuid-v7-ids-and-random-game-keys.md) | UUID v7 ids everywhere and a random, permanent game key for game subdomains | Accepted |
| [0014](./0014-nginx-as-the-reverse-proxy.md) | Use Nginx as the reverse proxy | Accepted |
| [0015](./0015-sanitize-html-for-rich-text.md) | Use sanitize-html to clean rich text on the server | Accepted |
| [0016](./0016-game-hosts-under-play-zappyo-games.md) | Serve games from subdomains of the main domain, under `play.zappyo.games` | Superseded in part by 0039 (protections stay) |
| [0017](./0017-internal-packages-built-with-tsc-read-from-source-in-dev.md) | Internal packages are compiled with `tsc`; tools read their source through a custom condition | Accepted |
| [0018](./0018-lefthook-and-tsx-for-developer-tooling.md) | Use Lefthook for git hooks and tsx to run TypeScript scripts | Accepted |
| [0019](./0019-optional-admin-two-factor.md) | Admin two-factor is optional and off by default | Accepted |
| [0020](./0020-ci-with-github-actions-gitleaks-and-pnpm-audit.md) | CI on GitHub Actions, with gitleaks for secrets and `pnpm audit` for dependencies | Accepted |
| [0021](./0021-proxy-reads-files-through-the-garage-web-endpoint.md) | The proxy reads game and media files through Garage's web endpoint | Accepted |
| [0022](./0022-third-party-game-test-runs-only-in-ci.md) | The end-to-end test that plays a third-party game runs only in CI | Accepted |
| [0023](./0023-open-source-engine-samples-as-test-builds.md) | Open-source engine samples stand in for the engine builds the owner has not sent | Accepted |
| [0024](./0024-lighthouse-report-and-demo-catalogue.md) | Lighthouse CI runs as a report (layout shift is the one gate) on a seeded demo catalogue; the gates widened by [FE-0033](../frontend/decisions/FE-0033-javascript-budget-and-lighthouse-gates.md) | Accepted |
| [0025](./0025-phase-4-seo-and-content-rules.md) | Phase 4 rules: one index switch per item, SEO fields saved by `seo.manage` or the item's editor, shared paths and reserved slugs, maintenance mode for the new routes | Accepted |
| [0026](./0026-admin-seo-settings-speak-media-ids.md) | The admin SEO settings speak media ids; the API keeps the storage key | Accepted |
| [0027](./0027-phase-5-advertising-rules.md) | Phase 5 rules: one provider key list, system placements, one site-wide public ad configuration, sizes as CSS variables, Cookie settings in the footer, H5 Games Ads inside the game frame | Accepted |
| [0028](./0028-phase-6-submission-rules.md) | Phase 6 rules: the submission transition table, append-only history, settings groups and limits, quarantined files and previews under a submission prefix, conversion re-runs the pipeline, a shared email renderer, a shared upload client | Accepted |
| [0029](./0029-cloudflare-turnstile-for-public-forms.md) | Cloudflare Turnstile on public forms, verified once by the API, failing closed, with a test mode that never calls Cloudflare | Accepted |
| [0030](./0030-phase-7-analytics-and-administration-rules.md) | Phase 7 rules: the core event list, 90-day raw events, a per-tab in-memory visitor id, the `analytics` and `features` settings groups, HOT and TOP badges, a day-partitioned event table, a test-only way for automated browsers | Accepted |
| [0031](./0031-phase-8-production-rules.md) | Phase 8 rules: built for a plain Ubuntu server (provider later), staging as a second Compose project on the same server, hosted Sentry with scrubbing, a `migrate` image, GHCR, Trivy, k6, age and rclone backups, alerts through Sentry, CSP reports to our own API, `HASH_KEY`, one runbook file, what launches | Accepted |
| [0032](./0032-deploy-and-rollback-on-one-server.md) | Deploy and roll back on one server: images to GHCR once after CI, a release folder per commit, one server-side deploy script that migrates, checks readiness and rolls back on its own, deploy jobs skipped without the SSH secrets, an idempotent Ubuntu setup script with ufw and `DOCKER-USER` limited to Cloudflare, ShellCheck in CI | Accepted |
| [0033](./0033-backups-from-one-container.md) | Backups from one container: `pg_dump` encrypted with age to public keys only and rclone copies of the games and media buckets that keep object metadata and 30 days of deleted files, a host systemd timer through `deploy.sh`, a marker the worker checks, restore into an empty database, `pnpm backup:check` restores a whole stack, migrations checked for live-database safety | Accepted |
| [0034](./0034-scenarios-on-the-release-images.md) | The end-to-end suites run nightly on the release images: `docker-compose.prod.yml` unchanged plus `check/compose.e2e.yml` (`NODE_ENV=test` for the API and worker only where the test switches are on, Mailpit, the tests' doors on 127.0.0.1), HTTPS on `zappyo.localhost` with a test authority each browser trusts (never `ignoreHTTPSErrors`), `E2E_EXTERNAL_SERVERS` in the Playwright config; a read-only smoke set after each staging deploy | Accepted |
| [0035](./0035-admin-suite-on-the-release-images.md) | The admin panel's whole browser suite runs nightly on the release stack of 0034, one job per browser engine; `compose.e2e.yml` also opens the admin's building-blocks gallery (`ADMIN_ENABLE_GALLERY`), and the admin Playwright config reads `E2E_EXTERNAL_SERVERS` | Accepted; point 1 replaced by 0036 |
| [0036](./0036-release-stack-gallery-and-signed-downloads.md) | On the release stack the admin gallery stays shut (the proxy refuses `/internal/*`) and its tests skip themselves there; the upload host passes a `GET` or `HEAD` that carries a signature, so a reviewer's download of a submission file works in production | Accepted |
| [0037](./0037-dependency-update-pull-requests.md) | Dependabot opens weekly, grouped update pull requests for the pnpm workspace, the GitHub Actions, the Dockerfiles and the Compose files, each reviewed and merged by a person; outside images are named by tag and digest, and CI pulls the list `infrastructure/docker/pinned-images.sh` prints | Accepted |
| [0038](./0038-owner-launch-answers.md) | The owner's launch answers: Cloudflare free plan (the game-host certificate settled by 0039), no backups, no uptime service, the load-test target, Cookiebot, the audit log enough for F4, Gmail SMTP, Sentry in production only, launch without ads, open-source engine samples accepted, legal pages written by the team | Accepted |
| [0039](./0039-game-hosts-one-label-under-zappyo-games.md) | Every host one label under `zappyo.games` so Cloudflare's free certificate covers it: games at `{gameKey}.zappyo.games` (the ID, not the slug), staging at `staging.zappyo.games` and `staging-…` hosts with `s` game keys; no Public Suffix List entry; 0016's protections stay | Accepted |

Area decisions are indexed in [backend/decisions](../backend/decisions/README.md),
[frontend/decisions](../frontend/decisions/README.md) and
[adminpanel/decisions](../adminpanel/decisions/README.md).

## Template

```markdown
# NNNN — <Short title that states the decision>

| | |
|---|---|
| **Status** | Proposed / Accepted / Superseded by NNNN / Rejected |
| **Date** | YYYY-MM-DD |
| **Decided by** | Owner / Team |
| **Affects** | Which apps, packages or docs |

## Context

What problem or question led to this decision? What constraints matter? Keep it short and factual.

## Decision

What we will do, in one or two clear sentences. Then any rules that follow from it.

## Why

The reasons, most important first.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| … | … | … |

## Consequences

- What becomes easier.
- What becomes harder, and what we accept.
- What we must remember to do because of this.

## When to revisit

The signal that would make us look at this again (traffic level, cost, team size, a missing feature).
```
