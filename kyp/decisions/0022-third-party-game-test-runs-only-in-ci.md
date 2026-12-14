# 0022 — The end-to-end test that plays a third-party game runs only in CI

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-14 |
| **Decided by** | Owner (2026-12-14: "run the external test in CI") / Team |
| **Affects** | `tests/e2e/scenarios/15-admin-integrates-an-external-game.spec.ts`, `.github/workflows/ci.yml`, `turbo.json`, `apps/web/lib/config.ts` (`WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS`); [testing.md](../testing.md), [backend/game-pipeline.md](../backend/game-pipeline.md) |

## Context

Scenario 15 ([testing.md](../testing.md) section 4) is "Admin integrates an authorised external iframe
game". Its value is that everything is real: the API fetches the game page and reads its embedding headers,
and a real browser frames it under our CSP. A local stand-in cannot do that: the API's safe fetch refuses
private addresses on purpose ([security.md](../security.md)), so a game served from the test machine is
refused before any header is read. The development sandbox cannot reach the game sites at all (its network
allows only common hosts). GitHub's CI runners can.

## Decision

1. Scenario 15 uses a real game from one of the owner's candidate sources
   ([backend/game-pipeline.md](../backend/game-pipeline.md) section 12): a MarketJS demo game, whose site
   offers its games for embedding in iframes. The trusted domain is `marketjs.com`.
2. The test is skipped unless `E2E_EXTERNAL_GAMES=true`. The CI scenarios job sets it, so it runs on every
   browser and phone project on every push and pull request. `turbo.json` passes the variable through.
3. The website reads its trusted external domains again every `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS`
   (300 by default, the API's own cache time). The end-to-end website sets it to 1, so the domain the test
   adds is in the CSP `frame-src` at once.
4. The test changes the shared Games settings only while it holds their lock, and puts them back after.

## Why

- Only a real site proves the check and the frame work together: headers, redirects, TLS and the browser's
  own CSP enforcement.
- Running it in CI keeps it in the normal flow: a red run shows a real break, not a test nobody runs.

## Options we considered

| Option | Why not |
|---|---|
| A local HTTPS game host with a test-only "allow private addresses" switch in the API | Adds a way around the private-address guard to production code; the guard is a security rule |
| Open the sandbox network to the game sites | The owner chose CI; it also leaves the test unrun everywhere else |
| Skip scenario 15 | The external method would ship untested end to end |

## Consequences

- When the game site is down, slow or changes its headers, the scenarios job fails although our code did
  not change. Read the failure first: "The page allows being embedded: failed" or a timeout means the site
  changed. Then pick another game from the owner's sources, or ask the owner.
- Locally the test shows as skipped. Run it with `E2E_EXTERNAL_GAMES=true` on a machine that can reach the
  site.
- The CI runners fetch one game page per browser project per run from MarketJS.

## When to revisit

When the owner signs a partner whose games we embed for real: test against that partner's game instead.
