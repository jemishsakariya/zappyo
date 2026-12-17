# BE-0037 — The production stack is checked from the outside before a server exists

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P8-PL-04, P8-BE-03) |
| **Affects** | `scripts/prod-check.ts`, `scripts/src/prod-check/`, `infrastructure/production/check/`, `tests/outside-access/`, `infrastructure/proxy/production/`, `infrastructure/proxy/templates/*.inc.template`, `.github/workflows/ci.yml` (jobs "Production stack check" and "Image scan (Trivy)"), [../../deployment.md](../../deployment.md) sections 3, 4 and 9 |

## Context

P8-PL-04 is done only when the stack runs on staging, and P8-BE-03 only when its script passes there. There
is no server yet (the owner chooses the hosting later, decision 0031 section 1). Without a check before
then, the production Compose file, the production proxy and the outside-access script would first run on
the day the server exists. Running the production stack on a test machine raises three problems: the
domain and its certificate, the settings production refuses (the bot check's test mode, which signing up
players needs), and Cloudflare, which cannot be part of a test (tests never call Google or Cloudflare).

## Decision

1. **`pnpm prod:check` starts `docker-compose.prod.yml` unchanged, with production settings.**
   `NODE_ENV=production` in every app, HTTPS origins, Turnstile mode, the real limits, read-only file
   systems. Only what a test machine cannot have is replaced, and `scripts/src/prod-check/plan.ts` lists it:
   the domain `zappyo.test`, reached on 127.0.0.1 through two free ports, with a certificate from a test
   authority made for the run (openssl, never committed, trusted through `NODE_EXTRA_CA_CERTS`); random
   secrets made for the run; Mailpit as the mail server; ClamAV's shipped signatures. The test clients
   connect to 127.0.0.1 but send the real host name as Host and TLS server name and check the certificate,
   like curl's `--connect-to` (`GAME_HEADERS_TEST_CONNECT_TO`, `OUTSIDE_ACCESS_CONNECT_TO`). The stack is
   removed with its volumes at the end.
2. **Player sign-up is the one step outside production.** The player checks need two accounts, and the API
   accepts the bot check's test token only when `NODE_ENV` is not `production`. At the end of the run, after
   every production check, the check restarts the API alone with `check/compose.check-players.yml`
   (`NODE_ENV=test`, `BOT_CHECK_MODE=test`), opens sign-up in the settings as an admin would, and runs the
   player checks. On staging and production the same script takes two existing accounts instead
   (`OUTSIDE_ACCESS_PLAYERS=email:password,email:password`).
3. **Cloudflare is stood in for by a network in its address range.** `check/compose.check.yml` puts the
   proxy on a Docker network in 173.245.48.0/24, one of Cloudflare's published ranges. A client container
   there sends `CF-Connecting-IP`; another on the edge network sends it too. The API's per-address login
   limit shows which address the proxy passed on: the header is believed from the Cloudflare range only.
4. **The outside-access checks are their own package, runnable against any stack.** `tests/outside-access`
   (`pnpm --filter @zappyo/outside-access check:outside` with `OUTSIDE_ACCESS_DOMAIN`) works out every host
   from the domain, as the production proxy names them, so it runs unchanged against staging. Checks whose
   input is not given (a draft page URL, a quarantined key, player accounts) are reported as skipped.
5. **The production proxy reuses the local proxy's game, preview and media rules.** The insides of those
   servers moved into shared include templates (`game-maps`, `game-host`, `preview-host`,
   `media-locations`), which both configurations include, so the local proxy's integration tests cover the
   production rules too.
6. **CI runs it.** The job "Production stack check" (45 minutes) pulls the images with retries for Docker
   Hub's rate limit and runs `pnpm prod:check`. The job "Image scan (Trivy)" builds the five images and fails
   on a HIGH or CRITICAL finding not listed with a reason in `.trivyignore`.

## Consequences

- When the server exists, P8-PL-04 and P8-BE-03 still need their staging run: the outside-access checks and
  the header test pointed at `staging.zappyo.games`, with Cloudflare in front for real.
- The check does not test Cloudflare's own settings (caching, firewall, certificates at the edge); that is
  P8-PL-05.
- A change to a production-only setting the check replaces (the domain, the certificate, the mail server) is
  not covered by it.
